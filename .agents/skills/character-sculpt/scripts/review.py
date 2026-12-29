"""One private Neon review per anonymous packet. Never interpret or reveal the verdict automatically."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import tempfile
from datetime import datetime, timezone


def now():
    return datetime.now(timezone.utc).isoformat()


def images(directory):
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(directory.glob("*.png")) if p.is_file() and not p.is_symlink()}


def collect(stream, folder, expected):
    """Successful transport and actual image reads are necessary. Neither grants art signoff."""
    seen = set()
    conversation, verdict = None, None
    for line in stream:
        item = json.loads(line)
        event = item["event"]
        data = item[event]
        if verdict is not None:
            raise ValueError("More events after final result")
        if event == "init":
            if conversation or Path(data["cwd"]).resolve() != folder.resolve():
                raise ValueError("Unexpected reviewer session")
            conversation = item["conversation_id"]
            continue
        if not conversation or data["conversation_id"] != conversation or item.get("conversation_id",conversation) != conversation:
            raise ValueError("Mixed or missing session")
        if event == "result":
            if data["status"] != "SUCCESS" or not data.get("response", "").strip():
                raise ValueError("Unsuccessful or empty review")
            verdict = data["response"]
        elif event == "step_update" and data.get("step_type") == "tool":
            if data.get("tool_name") != "read_file":
                raise ValueError("Unexpected tool")
            if data.get("state") == "DONE":
                p = Path(data["tool_info"]["parameters"]["Path"])
                if not p.is_absolute() or p.parent.resolve() != folder.resolve() or p.name not in expected:
                    raise ValueError("Read outside review packet")
                seen.add(p.name)
    if not verdict or seen != set(expected) or expected != images(folder):
        raise ValueError("Missing result, incomplete reads or altered images")
    return verdict


def write(path, value):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as temp:
        temp.write(value)
        temp.flush()
        os.fsync(temp.fileno())
    os.replace(temp.name, path)


def invoke(command, folder, output, timeout):
    def interrupt(*_):
        raise InterruptedError("Review interrupted")
    previous = signal.signal(signal.SIGTERM, interrupt)
    try:
        with (output/"stream.ndjson").open("xb") as out, (output/"errors.log").open("xb") as err:
            proc = subprocess.Popen(command, cwd=folder, stdout=out, stderr=err,
                                    stdin=subprocess.DEVNULL, start_new_session=True)
            try:
                return proc.wait(timeout)
            except BaseException:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                    try:
                        proc.wait(5)
                    except subprocess.TimeoutExpired:
                        pass
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.wait()
                raise
    finally:
        signal.signal(signal.SIGTERM, previous)


def run(packet, prompt, cli, model, seconds):
    expected = images(packet)
    if not expected or not any(k.startswith("ref-") for k in expected):
        raise ValueError("No reference images")
    output = packet.parent/"review"
    output.mkdir(mode=0o700)
    state = dict(status="STARTED", started=now(), files=expected, model=model, timeout=seconds)
    instruction = prompt.read_text()
    write(output/"prompt.txt", instruction)
    write(output/"status.json", json.dumps(state, indent=2))
    try:
        with tempfile.TemporaryDirectory(prefix="art-review-") as temp:
            scope = Path(temp).resolve()
            for name in expected:
                shutil.copyfile(packet/name, scope/name)
            if images(scope) != expected or (output.parent/"STOP").exists():
                raise InterruptedError("Source changed or intake stopped")
            cmd = [str(cli.resolve(strict=True)), "--sandbox", "--model", model, "--disable-slash-commands",
                   "--output-format", "stream-json", "--print-timeout", str(seconds)+"s", "--print", instruction]
            if invoke(cmd, scope, output, seconds+10):
                raise ValueError("Review command failed")
            with (output/"stream.ndjson").open() as stream:
                reply = collect(stream, scope, expected)
            if images(packet) != expected or (output.parent/"STOP").exists():
                raise InterruptedError("Packet changed or work paused during review")
            write(output/"response.txt", reply)
            state.update(status="RECORDED", response=hashlib.sha256(reply.encode()).hexdigest())
    except BaseException as error:
        state.update(status="HOLD", reason=type(error).__name__)
        raise
    finally:
        state.update(finished=now())
        write(output/"status.json", json.dumps(state, indent=2))
    print("Read and assess the saved verdict before unblinding", output/"response.txt")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("packet", "prompt", "cli"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--model", default="gemini-4-neon-xhigh")
    parser.add_argument("--seconds", type=int, default=720)
    opt = parser.parse_args()
    if not 30 <= opt.seconds <= 3600:
        parser.error("Use a bounded review window of 30 to 3600 seconds")
    run(**vars(opt))

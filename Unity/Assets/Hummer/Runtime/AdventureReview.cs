#if HUMMER_REVIEW
using System.Collections;
using UnityEngine;

namespace Hummer.Game
{
    public sealed partial class CampusGame
    {
        // Run only in the isolated review profile. Wait through a real
        // end-of-frame before accepting a location or its one-time reward.
        IEnumerator ReviewDoors()
        {
            Enter(Place.Adventure,true,false);
            yield return WaitScene();
            int passed=0, wallTicks=0, retracted=0;
            ClearInput();
            Advance(4);
            var route=AdventureData.Bearing(player.position,walk.Waypoint)*Mathf.Rad2Deg;
            float first=Mathf.Abs(Mathf.DeltaAngle(bearing,route));
            inputAngle=route+105;
            Advance(55);
            AdventureShortcut(KeyCode.X);
            Advance(65);
            float residual=Mathf.Abs(Mathf.DeltaAngle(heading,route));
            if(first>8||residual>2)
                Debug.LogError($"Path alignment off at entry {first:F2} or after X {residual:F2}");
            Debug.Log($"HUMMER_ROUTE first={first:F2} refocused={residual:F2}");
            var rooms=AdventureData.Load().rooms;
            for(int pass=0;pass<2;pass++)
            {
                walk.FreeRoam=pass==1;
                foreach(var d in rooms)
                {
                    ClearInput();
                    void Settle(Vector3 location)
                    {
                        motor.Reset(location,Mathf.Atan2(-d.nx,-d.nz));
                        ResetView();
                        Advance(3);
                        // A review teleport needs the same cut as actual room entry.
                        UpdateCamera(0,true);
                    }
                    // Test beside the opening. Many street markers are farther
                    // from the wall than the full length of the camera boom.
                    Vector3 outward=new Vector3(d.nx,0,d.nz);
                    var side=new Vector3(-d.nz,0,d.nx)*(pass==0?4.5f:-4.5f);
                    Settle(d.door+side+outward*1.05f);
                    // Sweep behind the facade, left to right and back in both modes.
                    // Use a tighter radius for the independent visibility check.
                    float start=inputAngle;
                    for(int i=0;i<=120;i++)
                    {
                        inputAngle=start+(pass==0?3:-3)*i;
                        UpdateCamera(Tick,false);
                        if(cameraLift>.001f)retracted++;
                        if(motor.Sight(pivot,eye.transform.position,.03f,.015f)<.998f)
                        {
                            Debug.LogError($"Camera crossed {d.slug} at {heading} degrees, tick {i}, pivot {pivot}, eye {eye.transform.position}, cat {player.position}");
                            break;
                        }
                        wallTicks++;
                    }
                    Settle(d.at);
                    if(walk.DoorSlug!=d.slug)
                    {
                        Debug.LogError($"No prompt for {d.slug} at {player.position}, got {walk.DoorSlug}");
                        continue;
                    }
                    var key=pass==0?KeyCode.B:KeyCode.X;
                    int before=walk.Coins;
                    AdventureShortcut(key);
                    if(!motor.InRoom||walk.Coins!=before||!awaitingRoom)
                        Debug.LogError($"Premature credit or missed door for {d.slug}");
                    yield return new WaitForEndOfFrame();
                    yield return null;
                    Advance(23);
                    if(pass==0)yield return Snap("room-"+d.slug);
                    bool inside=room&&room.activeInHierarchy&&walk.Area==d.name&&motor.InRoom;
                    int paid=walk.Coins-before;
                    AdventureShortcut(key);
                    Advance(3);
                    if(!inside||motor.InRoom||!campus.activeInHierarchy||paid!=(pass==0?15:0))
                        Debug.LogError($"Door {d.slug} in pass {pass}, inside {inside}, outside {!motor.InRoom}, paid {paid}");
                    else passed++;
                }
            }
            if(retracted==0)Debug.LogError("Camera sweep never encountered a wall.");
            Debug.Log($"HUMMER_DOORS passed={passed}/12 wallTicks={wallTicks} lifted={retracted}");
        }

        IEnumerator ReviewTag()
        {
            var chai=walk.Residents;
            ClearInput();
            if(!chai.Leading)Advance(140);
            if(!chai.Waiting)Advance(72);
            var marker=chai.GuidePosition;
            Advance(24);
            bool waited=chai.Waiting && Vector3.Distance(marker,chai.GuidePosition)<.02f;
            yield return Snap("chai-waits");
            int t=0;
            float worst=0;
            while(t++<248 && !chai.Tagged)
            {
                var d=chai.GuidePosition-player.position;
                float a=bearing*Mathf.Deg2Rad,c=Mathf.Cos(a),s=Mathf.Sin(a);
                stick=Vector2.ClampMagnitude(new Vector2(d.x*c-d.z*s,d.x*s+d.z*c),1);
                running=t>60;
                Advance(1);
                worst=Mathf.Max(worst,Vector3.Distance(marker,chai.GuidePosition));
                marker=chai.GuidePosition;
            }
            yield return Snap("chai-tag");
            var caught=chai.GuidePosition;
            stick=Vector2.zero;running=false;
            Advance(60);
            float dash=Vector3.Distance(caught,chai.GuidePosition);
            yield return Snap("chai-run");
            if(!waited||!chai.Tagged||dash<.25f||worst>.2f||walk.Friends!=1)
                Debug.LogError("Chai lost the invitation, the wait, or the return dash.");
            Debug.Log($"HUMMER_TAG waited={waited} tagged={chai.Tagged} ticks={t} travel={dash} worst={worst} friends={walk.Friends} position={chai.GuidePosition}");
        }

        // Follow the same trail and prompts as a player. Convert each heading
        // back to stick space because Simulate rotates input with the camera.
        IEnumerator ReviewAdventure()
        {
            if (walk == null || frozen || walk.Friends != 0 || walk.Finished)
            {
                Debug.LogError("HUMMER_ADVENTURE needs a fresh review walk");
                yield break;
            }
            if (walk.FreeRoam) walk.FreeRoam = false;
            bool caught = false, sunset = false;
            int ticks = 0, blocked = 0, followThrough = 0;
            var marker = player.position;
            for (; ticks < 14400 && !walk.Finished; ticks++)
            {
                int invited = walk.Friends;
                stick = Vector2.zero;
                running = false;
                if (held && ((motor.Phase=="gather" && motor.PhaseAge>=.52f) ||
                    (motor.Hanging && motor.PhaseAge >= .30f)))
                {
                    held = false;
                    motor.ReleaseJump();
                }
                if (!walk.Ending && (followThrough > 0 || motor.Grounded && motor.Phase != "gather"))
                {
                    string request = walk.Request;
                    if (request == "")
                    {
                        var d = walk.Waypoint - player.position;
                        float angle = bearing * Mathf.Deg2Rad;
                        float c = Mathf.Cos(angle), s = Mathf.Sin(angle);
                        stick = Vector2.ClampMagnitude(new Vector2(d.x * c - d.z * s, d.x * s + d.z * c), 1);
                        running = d.sqrMagnitude > 12;
                        // Near a tier the next print can be above a vertical
                        // riser. Keep steering through a normal running jump.
                        if (followThrough > 0) followThrough--;
                        else if (Vector3.Distance(marker, player.position) > .4f)
                        {
                            marker = player.position;
                            blocked = 0;
                        }
                        else if (++blocked > 24)
                        {
                            blocked = 0;
                            followThrough = 60;
                            Jump();
                        }
                    }
                    else if (!motor.Moving)
                    {
                        if (request == "jump") { held = true; Jump(); }
                        else if (pose != request || auto) Act(request);
                    }
                }

                Simulate();
                UpdateCamera(Tick, false);
                if (motor.Caught && walk.Request == "jump" && !caught)
                {
                    // Grip with a second press, then release to pull up.
                    held = true;
                    motor.Jump(true);
                    caught = true;
                    yield return Snap("reading-catch");
                }
                if (walk.Friends > invited)
                {
                    Debug.Log("HUMMER_INVITE " + walk.Friends + " " + pose + " tick " + ticks);
                    yield return Snap("invite-" + walk.Friends);
                    if(walk.Friends==1)yield return ReviewTag();
                }
                if (walk.Ending && walk.EndingTime >= 4 && !sunset)
                {
                    sunset = true;
                    yield return Snap("sunset");
                }
                if (ticks % 24 == 0) yield return null;
            }
            while (takingPicture) yield return null;
            if (!group) Debug.LogError("Missing in-game sunset on the keepsake");
            ClearInput();
            if (!caught || !sunset || walk.Friends != 5 || !walk.Finished || panel != Panel.End)
            {
                Debug.LogError($"HUMMER_ADVENTURE stalled at {walk.Objective}, {player.position}, {walk.Request}, {motor.Phase}");
                yield break;
            }
            yield return Snap("sunset-end");

            // Keep exploring, toggle the same free-roam preference as the HUD,
            // then return through Home so the saved walk must survive a reload.
            ContinueAfter();
            walk.FreeRoam = true;
            int coins = walk.Coins;
            stick = Vector2.up;
            Advance(44);
            ClearInput();
            Advance(30);
            var saved = player.position;
            Open(Panel.Pause);
            Enter(Place.Home);
            yield return WaitScene();
            Enter(Place.Adventure);
            yield return WaitScene();
            Advance(2);
            if (!walk.FreeRoam || !walk.Finished || walk.Friends != 5 || walk.Coins != coins ||
                walk.SessionOnly || Vector3.Distance(saved, player.position) > .04f)
            {
                Debug.LogError("HUMMER_ADVENTURE saved free roam did not resume");
                yield break;
            }
            yield return Snap("roam-return");
            walk.FreeRoam = false;
            Debug.Log($"HUMMER_ADVENTURE friends=5 catch={caught} sunset={sunset} saved=True ticks={ticks}");
        }
    }
}
#endif

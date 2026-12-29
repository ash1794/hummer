# How we built Hummer on Campus

[Play the website edition](https://hummer.ash1794.me/) · [How we test](design/ENGINEERING-REVIEW.md) · [Build from source](Unity/Web/README.md)

Eight students have 45 seconds to get to class. Hummer has other plans.

## 1.4.0 · 30 December 2026 · Scent trails

### A cat under your thumb

All nine cat actions are on screen during touch play. Turn your phone sideways and the rows join into one. Jump stays put when the game asks for a different pose. Watch from behind when Hummer settles into a sphinx or a nap. His hind paws tuck under him and his coat follows the fold.

Use **X** to face the next turn near a door. Use **B** or **Enter** to go inside. The journal names the landmarks on the big map. Choose a tracked place, perch or butterfly again to stop following it. A first greeting and its reward now happen together.

### Hummer’s rounds

This is the first public release of the loop we tested internally as 1.3.

In Free roam, watch a leaf land and press **F** or tap **Pounce**. Pin it three times to leave Hummer’s scent. Follow the prints or pick a different hunt in **Trails**. After three patches, a nap finishes your round. You can keep going for all six.

Each new place gives Hummer a reason to return. The first teaches him to read the wind. The second lets a meow change the leaf’s course once in each patch. Walk for free or spend 15 Meowcoins to wake nearby or 25 to travel farther than 70 metres to a familiar place. Bandanas stay unlocked when you spend.

Try a pounce from the starting spot. The gold cue accounts for how far Hummer can turn before takeoff. The leaf stays under his paws for a moment, the game saves the pin and a new gust changes the next jump. **Trails → Practise nearby** takes the coins and progress out of that test.

Website build `2ae381ea1d245f7f051818e4` · game source [9d1958a](https://github.com/ash1794/hummer/commit/9d1958aa36b6ff67eb8b0c3bf4b81de5413a517e) · [Design and tests](design/LEAF-ROUNDS.md)

## 1.3.0 · Private playtest

We tested the first version of Hummer’s rounds locally. It went into 1.4 alongside the touch and animation work. The website stayed on 1.2 while we played both versions.

## 1.2.0 · 29 December 2026 · Hummer in motion

### A new coat for Hummer

Open Meet Hummer and turn him sideways. His lean frame shows through the coat, the rings taper toward the tail tip, and his ears and whiskers move with him. Try a meow and watch his mouth, then start a wash and look for his weight shifting onto the supporting paw. The bandana now follows his new neckline.

We kept the movement controls and save data from 1.1.0. The new surface follows the existing joints after foot placement. On compact screens the game draws fewer guard hairs while keeping the same fitted body.

Website build `30c502676ab665b089ee6d3e` · game source [5cecc89](https://github.com/ash1794/hummer/commit/5cecc89)

## 1.1.0 · 29 December 2026 · Hummer knows the rest

### The cat who noticed the camera

The first jump used to end with a request to press another button. We wanted a cat parent to think *mine does that*. Land near the first pair and Hummer sits down on his own time. One ear turns. His eyes follow. Only then does he look straight into the phone. A little live print beside him freezes at the shutter. The running camera stays put.

It matters that you can leave. Walk away before the look and you have no picture. Come back and sit for it.

### The second picture is yours

The next students make room on the path. Try the same sit again and they are still waiting. Pick **Lounge** and the photographer comes down to paw height. The first frame we tried buried his folded paws in his white chest. Moving the phone sideways separated them. On a tall screen we moved the print up so the player can see the real cat and the photo together.

The other way through is to sprint, hold Jump and release. A picture taken at the top of a leap only counts if you land the trick.

### What you hear with your eyes shut

We caught Hummer making grass sounds on the paving and a coin ringing even when nobody stopped for a photo. His paws now follow the surface. The student lifting a phone has a small fabric sound. The background falls away as Hummer looks up. One shutter means a picture counted, even when two people share the frame. If time runs out you hear the class bell. Bring all eight together and Hummer purrs.

We check the score against the sounds and replay the same approach with a wrong pose, an interruption and a retry. Whether players remember the picture is a [separate question for playtesters](design/PHOTO-RECALL.md).

### Chai gets the last word

Hummer used to finish a meow to an oddly quiet lawn. Chai had opened her mouth, but the game was still using the same voice for Hummer. They now have separate voices. Walk over in Free roam and stand still for a moment. Chai can say hello first. In Adventure, hear the difference between her answering and her joining you.

The sound of a wash follows each lick. Nimbu’s football taps the ground a little more softly with each bounce. A missed landing no longer rings like a coin. The camera clicks when it takes a picture and stays quiet when you save it. At sunset the last cat has time to curl up before the purr.

Website build `d24b3a164d6a648a276f2636` · game source [facfd17](https://github.com/ash1794/hummer/commit/facfd17)

## Earlier website history

These are the recorded Unity website builds, newest first. The original exports shared the player label `1.0.0`. Their exact build IDs distinguish them. A separate store or portal can be on an earlier cut.

## 1.0.0 · Website releases

### 28 December 2026 · Engineering follow-up

We made the unusual runs part of rehearsal. What if you arrive at the last second, jump past the camera or finish with just one particular combination of students? We checked all 256 ways of including eight students in the final picture, then replayed 10,000 rounds. The [engineering review](design/ENGINEERING-REVIEW.md) connects the player problems to the engineering work.

Website build `a482242f9b501a645aa60c69` · game source [ac8b2f4](https://github.com/ash1794/hummer/commit/ac8b2f4)

### 28 December 2026 · Follow Chai

When Chai runs off, give chase. Stop for a moment and Chai waits. Tag a friend, play ball and gather everyone at sunset. A second thumb can face the goal while the first keeps Hummer moving. We also gave the player time to recover a missed pose in Late to Class.

Website build `3393e089d5bf8bd2d5bf2229` · game source [fdcb3f9](https://github.com/ash1794/hummer/commit/fdcb3f9)

### 28 December 2026 · A face for a link

A shared link needed its own picture. We gave it a dedicated JPEG and checked the preview with LinkedIn and X. The four files that run the Unity game stayed byte for byte identical.

Website build `352e65358c4cd73ff7930ae4` · [preview change](https://github.com/ash1794/hummer/commit/5793c67)

### 27 December 2026 · Did anyone play?

Opening a page and actually playing are two different things. The website began counting starts, first photos and finishes with Plausible. We tested a second run and photo export with measurement disabled. Saves and photographs stay on the player's device.

Website build `583405e8449b7e1752fe8903` · [measurement change](https://github.com/ash1794/hummer/commit/45f3fd2)

### 27 December 2026 · Following a turn

Holding a diagonal used to leave the camera looking the wrong way. The camera now follows a deliberate turn in Adventure and Free roam. A tap still lets Hummer sidestep. The trick was to keep his direction of travel steady while the camera catches up.

Website build `8d048c567fc39128a1328919` · [camera change](https://github.com/ash1794/hummer/commit/85b5ed5)

### 27 December 2026 · The earlier Unity cut

Hummer settled his hips over folded hind legs. On landing, the pair he was approaching kept their turn for the picture. This is the earliest website build in this record.

Website build `62965644f55c76bdaa40443b` · game source [7b1fe19](https://github.com/ash1794/hummer/commit/7b1fe19)

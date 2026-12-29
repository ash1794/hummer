# Hummer’s rounds

Website edition, Free roam. The separate Spark game and timed scoreboards keep their own rules.

## Promise

Stalk a leaf and pounce → pin it and keep its scent → learn to read the wind or wake at a known patch → choose a more elusive trail.

The primary verb is **pounce**. Timing a real jump against a curling leaf should be satisfying with the wallet hidden. A contact has a shadow, a soft crinkle and a brief pause under the paws. A miss has a direction and an immediate retry. The chase stays on the running camera. In the practice option a player can test the complete motion for five minutes with no progression, deadline, toasts for coins or payouts. Separate this question from completion rate. Watch for waiting in place, blind tapping and camera fights. If the player cannot explain the miss or stops voluntarily before five minutes, change the chase before tuning rewards.

## One outing

| Stage | Player decision | Consequence |
| --- | --- | --- |
| First few seconds | Watch the leaf on Mess Lawns, spring with F or tap Pounce | A clear first landing, then a new direction. No compulsory tutorial. |
| Each gust | Wait for the leaf to settle or intercept it while it moves | Getting too close on foot blows the leaf away. A near miss has a short recovery. |
| Three pins in a patch | Follow the suggested scent or pick a different patch in Trails | Mark this patch for the round. It becomes a permanent place Hummer knows. |
| Three distinct marked patches | Nap to finish, or continue into deceptive wind | Banking records the result. Pressing on gives a shot at a four, five or six patch best. The current marks survive a break. |
| Six marked patches | Take the nap | The outing ends. Familiar places, skills, the wallet, last result and record remain. |
| Next outing | Change the order, save coins by walking or sleep near a familiar hunt | Approach a different chase first and use the learned skills from the opening leap. |

A three-patch walk is the short goal. Longer sessions can cover all six, explore between hunts, pursue the existing cat invitations or try a different route. The 5–30 minute window is a pacing target, never a timer. Existing Adventure and Late to class still have their own endings. Free roam can always be played with the chase put away.

## What changes

The first distinct patch teaches Hummer to read the wind. A quiet stalk shows where the moving leaf will settle. A second distinct patch opens a deliberate meow that redirects the leaf across the approach. The first is perceptual power. The second adds a way to set up a jump, with a recovery period. Each familiar patch is also a new fast-travel option. Familiarity never gates the physical campus.

Early wind gives an honest pause. Later gusts bend, reverse or hesitate before touching down. Ground contact and Hummer’s movement rules stay consistent. Progress is remembered per patch, so the player can change plans halfway through without losing work.

## Economy

| State | Sources | Use |
| --- | --- | --- |
| Spendable Meowcoins, soft | Existing tricks and banked lines, first discoveries, greetings and chases. Each unique pin in the current outing pays five. | Spend 15 to wake at one familiar, unfinished patch. Walking, retrying and choosing the route are always free. |
| Lifetime earnings | Same credits as the wallet, including the opening balance of an old save | Permanent bandana thresholds of 30, 140, 360 and 720. A record, never an additional balance to spend. |
| Scent, local | Three successful pins in a patch | Converted to one round mark. Marked patches close for this outing. |
| Round marks, scarce | At most one per patch | Three to six marks become a finished round through an intentional nap. Only the current outing resets. |
| Familiarity | First mark at each of six places | Opens repeat destinations and the two skills. A permanent set of choices, with no duplicate awards. |

Friend invitations, journal discoveries, class portraits and score records are objectives or receipts. There are no other spendable resources. Three pins cover exactly one future ride. Fast travel saves walking time but skips opportunities for discoveries and combos. Players who always walk or finish the wardrobe can accumulate spare coins. That is a surplus risk. Do not add repairs, expired marks, daily debt or compulsory travel to force spending.

## Implementation and acceptance

1. Keep the moving target and contact test independent of the economy. Advance at the same fixed tick as CampusMotor. Use the actual launch and landing events. Use the same chase for practice.
2. Persist six bounded pin counts, a familiarity mask, selected patch and last/best results alongside the existing wallet and story. Keep transient wind motion, input edges and reservations out of the save. Ignore an interrupted jump. Save receipt and payment together.
3. Keep the Adventure trail separate. Reuse the collision grid and camera, hand control back on switching modes, and use the existing move controls on keyboard and touch. Avoid a second inventory screen.
4. Restore 1.2 saves without changing any bandana, pocket balance or friend. Exercise payment interruption, retried inputs, repeated landings, disabled storage, mode changes, resuming after three marks, all six routes and a second outing.
5. Verify the actual packaged Unity Web player with pointer, keyboard and simulated touch. Record which conclusions need a human or physical phone.

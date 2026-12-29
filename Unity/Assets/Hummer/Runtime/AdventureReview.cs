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
            float wallAngle=0, minReach=100, fastest=0;
            float maxRay=0, edgeMargin=1, closePitch=0, sprintEdge=1, sprintStep=0;
            Vector3 MidRay()=>eye.ViewportPointToRay(new Vector3(.5f,.5f,0)).direction;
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
            // Freeze one real pose. Both aspect ratios must fit the face
            // and every paw above the controls, including on the first use.
            ShowPhoto(true); FacePhoto();
            float originalAspect=eye.aspect;
            foreach(float aspect in new[]{originalAspect,.48f})
            {
                eye.aspect=aspect;
                UpdateCamera(0,true);
                var face=eye.WorldToViewportPoint(hummer.Joint(3).position);
                float foot=1;
                for(int j=27;j<=69;j+=14)
                {
                    var paw=hummer.Joint(j);
                    var pixel=eye.WorldToViewportPoint(paw.position+paw.forward*.045f-Vector3.up*.033f);
                    foot=Mathf.Min(foot,pixel.y);
                }
                Debug.Log($"HUMMER_FACE aspect={aspect:F2} head={face} paws={foot:F3} yaw={Mathf.DeltaAngle(LookYaw+180,inputAngle):F0}");
                if(face.x<.25f||face.x>.75f||face.y>.87f||foot<90/Height)Debug.LogError("Face photo crosses the shutter.");
                if(aspect==originalAspect)yield return Snap("face-photo");
            }
            eye.aspect=originalAspect;
            var photoMeshes=PortraitAssets(hummer);
            ShowPhoto(false);ResetView();UpdateCamera(0,true);
            yield return null;
            foreach(var mesh in photoMeshes)if(mesh)Debug.LogError("Photo exit kept "+mesh.name);
            yield return ReviewInsets();
            var rooms=AdventureData.Load().rooms;
            bool priorMotion=reduced;
            var originalCast=StudentModels.Current;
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
                    var side=new Vector3(-d.nz,0,d.nx)*(pass==0?1:-1);
                    // Door meshes can be inset, including under projecting roofs.
                    // Find pavement with a real, tall wall behind it.
                    bool Wall(out Vector3 pavement)
                    {
                        for(int j=0;j<9;j++)
                        for(int k=-8;k<44;k++)
                        {
                            var p=d.door+side*(4.5f+j*.65f)+outward*(k*.25f);
                            var behind=p-outward*1.12f;
                            float floor=motor.BaseHeight(p.x,p.z);
                            if(motor.Height(behind.x,behind.z)<floor+1.7f ||
                               motor.Height(p.x,p.z,float.PositiveInfinity,.63f)>floor+.27f)continue;
                            pavement=p;
                            return true;
                        }
                        pavement=d.at;
                        return false;
                    }
                    if(!Wall(out var nearWall))Debug.LogError("No nearby wall "+d.slug);
                    // Include flush contact and the narrow lens, the two worst half-planes.
                    for(int sweep=0;sweep<4;sweep++)
                    {
                        float aspect=eye.aspect;
                        if(sweep>=2)eye.aspect=390f/750;
                        var atWall=nearWall;
                        if(sweep%2==1)
                        {
                            for(int j=0;j<16;j++)
                            {
                                var q=atWall-.048f*outward;
                                if(motor.Height(q.x,q.z,float.PositiveInfinity,.361f)>motor.BaseHeight(q.x,q.z)+.25f)break;
                                atWall=q;
                            }
                        }
                        Settle(atWall);
                        float minEdge=1,rayMax=0,rayRise=0;
                        Vector3 worst=Vector3.zero;
                        float pitchMax=0;
                        // Sweep behind the facade, left to right and back in both modes.
                        // Use a tighter radius for the independent visibility check.
                        float start=inputAngle;
                        for(int i=0;i<=120;i++)
                        {
                            var beforeView=eye.transform.forward;
                            var beforeRay=MidRay();
                            inputAngle=start+(pass==0?3:-3)*i;
                            UpdateCamera(Tick,false);
                            rayMax=Mathf.Max(rayMax,Vector3.Angle(beforeRay,MidRay()));
                            rayRise=Mathf.Max(rayRise,Mathf.Asin(-MidRay().y)*Mathf.Rad2Deg);
                            if(cameraLift>.001f)retracted++;
                            pitchMax=Mathf.Max(pitchMax,Mathf.Asin(-eye.transform.forward.y)*Mathf.Rad2Deg);
                            minReach=Mathf.Min(minReach,Vector3.Distance(eye.transform.position,pivot));
                            fastest=Mathf.Max(fastest,Vector3.Angle(beforeView,eye.transform.forward));
                            // Check the visible animal as well as the sightline to the pivot.
                            void Landmark(Vector3 at)
                            {
                                var uv=eye.WorldToViewportPoint(at);
                                float edge=Mathf.Min(Mathf.Min(uv.x,1-uv.x),Mathf.Min(uv.y-.087f,.974f-uv.y));
                                if(uv.z<=eye.nearClipPlane)edge=-1;
                                if(edge<minEdge){minEdge=edge;worst=uv;}
                            }
                            Landmark(hummer.EarLine);
                            Landmark(hummer.Joint(3).position+player.forward*.132f-Vector3.up*.035f);
                            Landmark(player.position+Vector3.up*.236f);
                            if(pass==0&&sweep<2&&i==69&&(d.slug=="library"||d.slug=="dining"))yield return Snap((sweep==0?"wall-":"flush-")+d.slug);
                            if(motor.Sight(pivot,eye.transform.position,.03f,.015f)<.998f)
                            {
                                Debug.LogError($"Camera crossed {d.slug} at {heading} degrees, tick {i}, pivot {pivot}, eye {eye.transform.position}, cat {player.position}");
                                break;
                            }
                            wallTicks++;
                        }
                        // The standard sweep keeps its original 37-degree bound.
                        // At physical contact the cat's face is closer to the wall
                        // than the camera's minimum standoff, so look down the wall.
                        bool flush=(sweep&1)!=0;
                        if(flush)closePitch=Mathf.Max(closePitch,pitchMax);
                        else wallAngle=Mathf.Max(wallAngle,pitchMax);
                        maxRay=Mathf.Max(maxRay,rayMax);
                        edgeMargin=Mathf.Min(edgeMargin,minEdge);
                        if(minEdge<.025f||rayMax>6||rayRise>(flush?80.5f:59f))
                            Debug.LogError($"Unsafe framing at {d.slug} sweep {sweep}, margin {minEdge:F3} at {worst:F3}, centre step {rayMax:F2}°, centre pitch {rayRise:F1}°.");
                        eye.aspect=aspect;
                    }
                    // Approach the same face at a sprint. Turning in place
                    // cannot expose a follow arm that lags the cat into a wall.
                    Settle(nearWall+outward*2.45f);
                    inputAngle+=180;
                    bearing=heading=inputAngle;
                    UpdateCamera(0,true);
                    running=true;
                    stick=Vector2.down;
                    float fastestApproach=0,lowestMargin=1;
                    var launch=player.position;
                    for(int i=0;i<74;i++)
                    {
                        var prior=MidRay();
                        Advance(1);
                        var face=eye.WorldToViewportPoint(hummer.Joint(3).position+player.forward*.132f-Vector3.up*.035f);
                        fastestApproach=Mathf.Max(fastestApproach,Vector3.Angle(prior,MidRay()));
                        lowestMargin=Mathf.Min(lowestMargin,Mathf.Min(face.y,1-face.y));
                        if(face.z<=eye.nearClipPlane||motor.Sight(pivot,eye.transform.position,.03f,.015f)<.998f)
                        {
                            Debug.LogError($"Blocked at {d.slug} while running on frame {i}.");
                            break;
                        }
                    }
                    sprintEdge=Mathf.Min(sprintEdge,lowestMargin);
                    sprintStep=Mathf.Max(sprintStep,fastestApproach);
                    if(fastestApproach>6||lowestMargin<.11f||Vector3.Distance(player.position,launch)<2.25f)
                        Debug.LogError($"Failed approach to {d.slug} centre step {fastestApproach:F2}° edge margin {lowestMargin:F2}.");
                    ClearInput();
                    Settle(d.at);
                    if(walk.DoorSlug!=d.slug)
                    {
                        Debug.LogError($"No prompt for {d.slug} at {player.position}, got {walk.DoorSlug}");
                        continue;
                    }
                    AdventureShortcut(KeyCode.X);
                    if(motor.InRoom||awaitingRoom||!walk.ShowsOnlyRoom(null))
                        Debug.LogError("Guide shortcut opened "+d.slug);
                    var key=pass==0?KeyCode.B:KeyCode.Return;
                    if(d.slug=="lecture"&&pass==0)yield return Snap("door-badge");
                    int before=walk.Coins;
                    reduced=pass==1;
                    AdventureShortcut(key);
                    if(!walk.ShowsOnlyRoom(d.slug)||campus.activeInHierarchy||doorFade==reduced)
                        Debug.LogError($"Outdoor content on entry frame {d.slug} reduced={reduced}");
                    if(!motor.InRoom||walk.Coins!=before||!awaitingRoom)
                        Debug.LogError($"Premature credit or missed door for {d.slug}");
                    yield return new WaitForEndOfFrame();
                    yield return null;
                    Advance(23);
                    if(pass==0)yield return Snap("room-"+d.slug);
                    if(originalCast==null||StudentModels.Current!=originalCast)
                        Debug.LogError("Student meshes rebuilt entering "+d.slug);
                    bool inside=room&&room.activeInHierarchy&&walk.Area==d.name&&motor.InRoom;
                    int paid=walk.Coins-before;
                    if(pass==0&&d.slug=="library")
                    {
                        var reader=d.people[2];
                        var start=player.position;
                        var student=GameObject.Find("Student 2").GetComponent<SkinnedMeshRenderer>();
                        var head=student.bones[2];
                        // Check the cue from both sides and from directly
                        // behind, including a table between Hummer and the reader.
                        var approaches=new[]{new Vector3(3.1f,0,2.38f),new Vector3(-2.1f,0,.08f),
                            new Vector3(2.12f,0,.07f),new Vector3(.22f,0,-2.07f)};
                        for(int sample=0;sample<approaches.Length;sample++)
                        {
                            var v=approaches[sample];
                            motor.Reset(reader.at+v,Mathf.Atan2(-v.x,-v.z));
                            ResetView();Advance(56);UpdateCamera(0,true);
                            if(sample==0)yield return Snap("reading-before");
                            var beforeLook=head.rotation;
                            Act("meow");Advance(47);
                            float turn=Quaternion.Angle(head.rotation,beforeLook);
                            Debug.Log($"HUMMER_READER angle={sample} turn={turn:0.0}deg seat={student.transform.position} cat={player.position}");
                            if(turn<10)Debug.LogError($"Reader missed a call at angle {sample}.");
                            if(sample==0)yield return Snap("reading-heard");
                            else if(sample==1)yield return Snap("reading-side");
                            else if(sample==3)yield return Snap("reading-back");
                            Advance(312);
                        }
                        motor.Reset(start,0);ResetView();Advance(7);
                    }
                    AdventureShortcut(KeyCode.X);
                    if(!motor.InRoom||!walk.ShowsOnlyRoom(d.slug))
                        Debug.LogError("Guide shortcut left "+d.slug);
                    AdventureShortcut(key);
                    if(!walk.ShowsOnlyRoom(null))Debug.LogError($"Outdoor content missing on exit frame {d.slug}");
                    reduced=priorMotion;
                    Advance(3);
                    if(StudentModels.Current!=originalCast)Debug.LogError("Student meshes rebuilt leaving "+d.slug);
                    if(!inside||motor.InRoom||!campus.activeInHierarchy||paid!=(pass==0?15:0))
                        Debug.LogError($"Door {d.slug} in pass {pass}, inside {inside}, outside {!motor.InRoom}, paid {paid}");
                    else passed++;
                }
            }
            if(wallTicks!=rooms.Length*2*4*121||passed!=rooms.Length*2)
                Debug.LogError("Incomplete room or camera coverage.");
            if(retracted==0)Debug.LogError("Camera sweep never encountered a wall.");
            if(wallAngle>37||fastest>6||closePitch>81)Debug.LogError("Wall avoidance caused a camera snap.");
            Debug.Log($"HUMMER_APPROACH worstStep={sprintStep:F2} margin={sprintEdge:F3}");
            Debug.Log($"HUMMER_DOORS passed={passed}/12 wallTicks={wallTicks} lifted={retracted} maxPitch={wallAngle:F1} minReach={minReach:F2} maxStep={fastest:F1} maxRay={maxRay:F1} margin={edgeMargin:F3} contactPitch={closePitch:F1}");
        }

        // No orbit or path button. A full forward hold, a pause to read,
        // and the gold action should reach both cats on a portrait screen.
        IEnumerator ReviewLawn()
        {
            Enter(Place.Adventure,true,false);
            yield return WaitScene();
            float oldAspect=eye.aspect;
            eye.aspect=390f/844;
            touch=true;
            Advance(80);
            int visible=0,samples=0;
            for(int i=0;i<2;i++)
            {
                steeringFinger=17;stickCenter=Pad;
                Deflect(Pad+Vector2.down*115f);
                string ask=i==0?"meow":"purr";
                int tick=0;
                while(tick++<1280&&walk.Request!=ask)
                {
                    Advance(1);
                    if(i==1 && tick>66 && walk.Residents.Leading)
                    {
                        Vector3 pos=eye.WorldToViewportPoint(walk.Residents.GuidePosition+Vector3.up*.34f);
                        if(pos.z>0 && pos.x>.02f && pos.x<.98f && pos.y>.1f && pos.y<.88f)visible++;
                        samples++;
                    }
                }
                Advance(77);
                var offset=walk.Target-player.position;
                float reach=Vector3.Dot(player.forward,offset);
                Debug.Log($"HUMMER_THUMB target={ask} ticks={tick} afterRead={reach:F2} guide={visible}/{samples}");
                if(tick>=1280 || walk.Request!=ask || reach<.57f)
                    Debug.LogError("Holding up ran through a greeting or lost the lawn.");
                yield return TapWhileSteering(ask);
                Advance(i==0?40:76);
                if(walk.Friends!=i+1)Debug.LogError("A moving greeting didn't count.");
                StopSteering();Advance(70);
            }
            if(samples<500 || visible<samples*.75f)
                Debug.LogError("Chai is too hard to follow at mobile width.");
            // Use the same recenter action as a tap on the gold target.
            // Reaching the pitch should take one turn, even if a thumb stays
            // down at full deflection until the pounce cue comes into view.
            yield return new WaitForEndOfFrame();
            steeringFinger=18;stickCenter=Pad;
            Deflect(Pad+Vector2.down*115f);
            if(goalHeader.width<=0 || !TurnTouch(19,goalHeader.center) || steeringFinger!=18 ||
                stick.y<.98f || Mathf.Abs(Mathf.DeltaAngle(inputAngle,AdventureData.Bearing(player.position,walk.Waypoint)*Mathf.Rad2Deg))>1f)
                Debug.LogError("The second thumb lost the objective or released the steering stick.");
            StopSteering();
            Advance(89);
            var mark=walk.Waypoint;
            var launch=player.position;
            steeringFinger=18;stickCenter=Pad;
            Deflect(Pad+Vector2.down*115f);
            int crossing=0;
            while(crossing++<1030&&walk.Request!="pounce")
            {
                Advance(1);
                if(crossing==642 && (walk.SuggestedMove!="" || walk.RouteHint==""))
                    Debug.LogError("An optional trick displaced the cricket pitch mid-run.");
                if(crossing==307 || crossing==642 || crossing==803)
                {
                    eye.aspect=oldAspect;
                    yield return Snap("to-field-"+crossing);
                    eye.aspect=390f/844;
                }
            }
            Advance(52);
            Debug.Log($"HUMMER_FIELD {launch} via {mark} to {walk.Target} at {player.position} ticks={crossing} cue={walk.Request}");
            if(crossing>1030 || walk.Request!="pounce")
                Debug.LogError("A single aim from the Dhaba missed the pitch.");
            StopSteering();Advance(9);
            Act("pounce");Advance(46);
            if(walk.Friends!=3)Debug.LogError("The approach to Nimbu lost the joint landing.");
            eye.aspect=oldAspect;
            ClearInput();touch=false;
        }

        IEnumerator ReviewTag()
        {
            var chai=walk.Residents;
            ClearInput();
            for(int t0=0;t0<212 && !chai.Waiting;t0++)Advance(1);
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
            int taps=0,answers=0;
            float lastImpact=2;
            walk.Residents.Replied+=(at,variant)=>{
                if(variant==1)answers++;
            };
            walk.Residents.BallHit+=(at,impact)=>{
                if(!(impact>0 && impact<lastImpact) || impact<1 && at.y>.14f)
                    Debug.LogError($"Ball sound away from contact at {at}, impulse {impact}");
                lastImpact=impact;
                taps++;
            };
            bool caught = false, sunset = false, approached = false;
            int ticks = 0, blocked = 0, followThrough = 0;
            int legs=0,flight=0;
            bool aligned=false, framedStage=false;
            float closest=20,highest=0,stepSize=0;
            Vector3 companion=walk.Residents.PositionOf(4);
            float homeStep=0,nearest=100;
            int together=0;
            bool avenue=false,arrived=false;
            var nimbu=walk.Residents.PositionOf(2);
            float furthest=0,largestStep=0;
            Vector3 wicket=default,lastBall=default;
            var lastGuide=walk.Residents.GuidePosition;
            var marker = player.position;
            for (; ticks < 14400 && !walk.Finished; ticks++)
            {
                int invited = walk.Friends;
                if(invited==5 && !walk.Ending)
                {
                    // Check each stride before Gather has any chance to
                    // put a missing cat at its seat for the end photograph.
                    Vector3 at=walk.Residents.PositionOf(4);
                    if(!avenue && Vector3.Distance(at,walk.Stage)<99)
                    {
                        AdventureShortcut(KeyCode.X);
                        avenue=true;
                    }
                    if(!walk.Residents.AtMat(4))
                    {
                        float separation=Vector3.Distance(player.position,at);
                        nearest=Mathf.Min(nearest,separation);
                        var screen=eye.WorldToViewportPoint(at+Vector3.up*.32f);
                        if(screen.z>0 && screen.x>.07f && screen.x<.93f && screen.y>.12f && screen.y<.88f && separation<10)
                        {
                            if(++together==105)yield return Snap("running-home");
                        }
                    }
                    homeStep=Mathf.Max(homeStep,Vector3.Distance(companion,at));
                    companion=at;
                    if(!arrived && walk.Request=="nap")
                    {
                        arrived=true;
                        int waiting=0;
                        for(int i=0;i<5;i++)if(walk.Residents.AtMat(i))waiting++;
                        Debug.Log($"HUMMER_HOME visible={together} step={homeStep:F3} clearance={nearest:F3} waiting={waiting}");
                        if(waiting<5 || homeStep>.21f || nearest<.66f || together<105)
                            Debug.LogError("Return run lost a companion, crossed Hummer or skipped an arrival.");
                        yield return Snap("all-home");
                    }
                }
                // At the aisle the next paw print turns sharply into the
                // arena. Use the same turn cue a portrait player can tap.
                if(!framedStage && walk.TargetType=="stage" && Vector3.Distance(player.position,walk.Stage)<20)
                {
                    AdventureShortcut(KeyCode.X);
                    framedStage=true;
                }
                if(invited==2 && !aligned && Vector3.Distance(player.position,walk.Target)<20)
                {
                    // Face the pitch with the actual waypoint button. Steering
                    // aims the cat independently in this automated playthrough.
                    AdventureShortcut(KeyCode.X);
                    aligned=true;
                }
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
                if(invited==2 && (pose=="pounce" || flight>0))
                {
                    var other=walk.Residents.PositionOf(2);
                    if(!(walk.Residents.PlayTarget is Vector3 ball) || ball.y< -1.929f || ball.y> -1.69f)
                        Debug.LogError("Nimbu lost the ball or it left its bounce envelope.");
                    else if(flight==0)wicket=lastBall=ball;
                    else
                    {
                        if(Vector3.Distance(lastBall,ball)>.131f)
                            Debug.LogError("Discontinuous pitch ball.");
                        lastBall=ball;
                        if(flight==17 && (ball.y< -1.8f || Vector3.Distance(wicket,ball)<1.12f))
                            Debug.LogError("Pitch contact missed the leap.");
                    }
                    stepSize=Mathf.Max(stepSize,Vector3.Distance(other,nimbu));
                    nimbu=other;
                    closest=Mathf.Min(closest,Vector3.Distance(other,player.position));
                    highest=Mathf.Max(highest,other.y+2);
                    if(++flight==2||flight==10||flight==17||flight==24)
                    {
                        yield return Snap("pitch-"+flight);
                        // Orthogonal witness of this same tick. Restore the
                        // actual follow camera before advancing the simulation.
                        Vector3 cameraAt=eye.transform.position;
                        var look=eye.transform.rotation;
                        var focus=player.position+Vector3.up*.27f;
                        eye.transform.position=focus-player.right*2.25f+Vector3.up*.28f;
                        eye.transform.LookAt(focus);
                        yield return Snap("bound-"+flight);
                        eye.transform.SetPositionAndRotation(cameraAt,look);
                    }
                    if(walk.Friends>invited)
                    {
                        Debug.Log($"HUMMER_PITCH flight={flight} step={stepSize:F3} clearance={closest:F3} height={highest:F3}");
                        if(flight<10 || stepSize>.125f || closest<.66f || highest<.26f || !motor.Landed)
                            Debug.LogError("Shared pounce lost its landing or clearance.");
                    }
                }
                if (walk.Friends > invited)
                {
                    if(walk.Friends==5)companion=walk.Residents.PositionOf(4);
                    Debug.Log("HUMMER_INVITE " + walk.Friends + " " + pose + " tick " + ticks);
                    yield return Snap("invite-" + walk.Friends);
                    if(walk.Friends==1)
                    {
                        yield return ReviewTag();
                        lastGuide=walk.Residents.GuidePosition;
                    }
                    if(walk.Friends==2)
                    {
                        Debug.Log($"HUMMER_CHASE legs={legs} furthest={furthest:F1} step={largestStep:F3}");
                        if(legs<3 || furthest>18 || largestStep>.2f)
                            Debug.LogError("Chai broke stride or disappeared on the way to Toofan.");
                    }
                }
                if (walk.Friends==1 && walk.Residents.Leading)
                {
                    var guide=walk.Residents.GuidePosition;
                    largestStep=Mathf.Max(largestStep,Vector3.Distance(guide,lastGuide));
                    lastGuide=guide;
                    furthest=Mathf.Max(furthest,Vector3.Distance(guide,player.position));
                    if(legs<4 && Vector3.Distance(player.position,walk.Target)<98-23*legs)
                    {
                        legs++;
                        yield return Snap("chase-"+legs);
                    }
                }
                if (!approached && walk.TargetType=="stage" && Vector3.Distance(player.position,walk.Stage)<17)
                {
                    approached=true;
                    yield return Snap("sunset-approach");
                    var spot=eye.WorldToScreenPoint(walk.Stage+Vector3.up*.65f);
                    if(spot.z<=0 || spot.x<=0 || spot.x>=Screen.width ||
                       goalCue.Contains(new Vector2(spot.x, Screen.height-spot.y)/Scale))
                        Debug.LogError("The sunset gathering is out of view or behind its waypoint.");
                }
                if (walk.Ending && walk.EndingTime >= 4 && !sunset)
                {
                    sunset = true;
                    yield return Snap("sunset");
                }
                if (ticks % 24 == 0) yield return null;
            }
            while (takingPicture) yield return null;
            if (!group||group.isReadable) Debug.LogError("Sunset crop must be a display-only texture.");
            ClearInput();
            if (!caught || !approached || !arrived || !sunset || walk.Friends != 5 || !walk.Finished || panel != Panel.End)
            {
                Debug.LogError($"HUMMER_ADVENTURE stalled at {walk.Objective}, {player.position}, {walk.Request}, {motor.Phase}");
                yield break;
            }
            Debug.Log($"HUMMER_FIELD_AUDIO guide={answers} contacts={taps}");
            if(answers!=1 || taps!=4)
                Debug.LogError($"Expected one answer from Chai, one strike and three ball bounces, saw {answers}/{taps}.");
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

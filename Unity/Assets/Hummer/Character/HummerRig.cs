using UnityEngine;
using UnityEngine.Rendering;

namespace Hummer.Game
{
    // The player owns heading, world travel and jumps. One child applies
    // CAT_SCALE. Node zero is the browser's animated mesh pivot, never the player.
    public sealed class HummerRig : MonoBehaviour, System.IDisposable
    {
        static readonly int Dye = Shader.PropertyToID("_Dye");
        static readonly int Tone = Shader.PropertyToID("_Tint");
        static readonly int Flank = Shader.PropertyToID("_Flank");
        static readonly int Ink = Shader.PropertyToID("_Ink");
        static readonly int Bib = Shader.PropertyToID("_Bib");
        static readonly int Iris = Shader.PropertyToID("_Iris");
        static readonly int Lift = Shader.PropertyToID("_Lift");
        static readonly int Eye = Shader.PropertyToID("_Gaze");
        static readonly int EyeFrame = Shader.PropertyToID("_EyeFrame");
        Transform head;
        static readonly int Floor = Shader.PropertyToID("_Whiskers");
        static readonly int PriorFloor = Shader.PropertyToID("_OldWhiskers");
        Vector4 previousFloor;
        HummerData data;
        Transform[] nodes, lidFrames;
        readonly SkinnedMeshRenderer[] renderers = new SkinnedMeshRenderer[3];
        SkinnedMeshRenderer hair;
        Mesh guardHairs;
        Mesh[] studioMeshes;
        readonly MaterialPropertyBlock[] blocks = new MaterialPropertyBlock[3];
        HummerPose current, outgoing, scratch, band;
        HummerPlume plume;
        readonly HummerTail tail = new HummerTail();
        readonly HummerCarriage carriage = new HummerCarriage();
        internal bool Playable { get; set; }
        internal FittedPlayback Replacement { get; private set; }

        internal void UseFittedCharacter()
        {
            if (Replacement!=null) return;
            var replacement=new FittedPlayback(transform,nodes,lidFrames,data.Parents);
            try
            {
                replacement.Update(0,"",0,1,current.Gaze);
                replacement.Coat(fullness);
                FineCoat(false);
                renderers[0].enabled=false;
                renderers[1].enabled=false;
                renderers[2].enabled=false;
                Replacement=replacement;
            }
            catch { replacement.Dispose(); throw; }
        }
        readonly HummerFooting footing = new HummerFooting();
        readonly Transform[] pads=new Transform[4];
        readonly Vector4[] padPositions=new Vector4[4];
        static readonly int PawContact=Shader.PropertyToID("_PawContact");

        // These are the same points the browser uses for paw plants. Keep
        // world coordinates, since the camera rotates around the portrait.
        internal Vector3 Interest { get; set; }
        // Only the opening class portrait owns this secondary motion.
        internal float PhoneLook { get; set; } = -1;
        internal static readonly Vector3 PhoneAxis = new Vector3(.39f,.135f,1f).normalized;
        int tongue;
        // The baked wash retracts the tongue to almost zero between
        // strokes. Read the blended tick, even on frames we don't draw.
        internal bool Licking => tongue>0 && current.Joints[tongue].S.y>.68f;
        internal Vector3 FaceCentre => nodes[3].position;
        internal Vector3 EarLine => FaceCentre + Vector3.up * .21f;
        internal Vector3 PlumePoint(int sample) => nodes[data.Tail+1+sample].position;
        internal Vector3 PawPoint(int index) => pads[index].position +
            pads[index].forward*(.045f*transform.lossyScale.y);
        static readonly int AirHeight=Shader.PropertyToID("_Airborne");
        static readonly int Resting=Shader.PropertyToID("_Resting");
        static readonly int Cheek=Shader.PropertyToID("_CheekContact");
        MaterialPropertyBlock contact;
        // Measure settling from the head and shoulders rather than the name
        // of a clip. The shadow arrives with the body, even mid-transition.
        float Contacts(out Vector4 cheek)
        {
            for(int i=0;i<4;i++) padPositions[i]=PawPoint(i);
            // When he lies on his side the cheek falls outside the chest
            // shadow. Follow the joint, including the return to standing.
            Vector3 p=FaceCentre;
            float lift=transform.InverseTransformPoint(p).y;
            cheek=new Vector4(p.x,p.y,p.z,Mathf.SmoothStep(0,1,Mathf.InverseLerp(.48f,.28f,lift)));
            return Mathf.SmoothStep(0,1,Mathf.InverseLerp(1.06f,.37f,lift));
        }
        public float Contact(Material material)
        {
            material.SetFloat(Resting,Contacts(out var cheek));
            material.SetVectorArray(PawContact,padPositions);
            material.SetVector(Cheek,cheek);
            return cheek.w;
        }
        internal void Ground(Renderer patch,float height)
        {
            contact??=new MaterialPropertyBlock();
            contact.SetFloat(AirHeight,height);
            contact.SetFloat(Resting,Contacts(out var cheek));
            contact.SetVectorArray(PawContact,padPositions);
            contact.SetVector(Cheek,cheek);
            patch.SetPropertyBlock(contact);
        }
        HummerTake previous;
        float phase, clock, pace, steering, transition, blendTime, previousAge, entry;
        float fullness = 1f, lastLift = 1f;
        bool initialized;
        float sinceCommit;

#if HUMMER_REVIEW
        internal Transform Joint(int index) => nodes[index];
        internal int TailBase => data.Tail+1;
#endif
        public static HummerRig Spawn(Transform parent)
        {
            var rig = new GameObject("Hummer").AddComponent<HummerRig>();
            try
            {
                rig.data = HummerData.Acquire();
                rig.transform.SetParent(parent,false);
                rig.transform.localScale = Vector3.one*rig.data.Scale;
                rig.Build();
                return rig;
            }
            catch
            {
                rig.Dispose();
                RuntimeAssets.Remove(rig.gameObject);
                throw;
            }
        }

        static Transform Child(Transform parent,string name)
        {
            var child = new GameObject(name).transform;
            child.SetParent(parent,false);
            return child;
        }

        void Build()
        {
            footing.Bind(data.Names);
            var bones = new Transform[data.Names.Length];
            nodes = new Transform[bones.Length+1];
            nodes[0] = Child(transform,"Body pivot");
            lidFrames=new Transform[nodes.Length];
            for (int i = 0; i < bones.Length; i++)
            {
                var parent=nodes[data.Parents[i]+1];
                var lid=data.Lids[i];
                if(lid!=null)
                {
                    parent=lidFrames[i+1]=Child(parent,"Lid plane");
                    parent.localRotation=HummerShape.Orbit(i)*lid.Rotation;
                    parent.localScale=lid.Stretch;
                }
                nodes[i+1] = bones[i] = Child(parent,data.Names[i]);
                if(data.Names[i]=="Head")head=bones[i];
                if(data.Names[i]=="Tongue 3")tongue=i+1;
                if(lid!=null)bones[i].localRotation=HummerData.LidBasis.Alignment;
            }
            if(!head)throw new System.IO.InvalidDataException("Missing head for eye alignment");
            int pawCount=0;
            foreach(var bone in bones)
                if(bone.name=="Paw")pads[pawCount++]=bone;
            if(pawCount!=4)throw new System.IO.InvalidDataException("Expected four paw controls");
            for (int i = 0; i < 3; i++)
            {
                var mesh = data.Meshes[i];
                var skin = Child(nodes[0],mesh.name).gameObject.AddComponent<SkinnedMeshRenderer>();
                renderers[i] = skin;
                blocks[i] = new MaterialPropertyBlock();
                skin.sharedMesh = mesh;
                skin.sharedMaterial = data.Materials[i];
                skin.bones = bones;
                skin.rootBone = nodes[0];
                skin.localBounds = mesh.bounds;
                skin.quality = SkinQuality.Bone4;
                skin.skinnedMotionVectors = true;
                skin.motionVectorGenerationMode = MotionVectorGenerationMode.Object;
                skin.shadowCastingMode = ShadowCastingMode.TwoSided;
                skin.receiveShadows = true;
            }
            current = new HummerPose(nodes.Length);
            outgoing = new HummerPose(nodes.Length);
            scratch = new HummerPose(nodes.Length);
            band = new HummerPose(nodes.Length);
            plume = new HummerPlume(data.Tail+1);
            Colourway(0,Color.white,Color.white,Color.white,Color.white,Color.white);
            Scarf(false,new Color32(195,51,43,255));
            Pose("",0,0,0,0);
            carriage.Bind(current.Joints);
            initialized = false;
        }

        // Palette values are linear. Variant zero keeps the authored hero
        // atlas. Residents share the geometry and never clone a material.
        internal void Colourway(int variant,Color baseCoat,Color flank,Color ink,Color bib,Color iris)
        {
            for (int i = 0; i < 2; i++)
            {
                blocks[i].SetVector(Tone,new Vector4(baseCoat.r,baseCoat.g,baseCoat.b,variant));
                blocks[i].SetVector(Flank,flank);
                blocks[i].SetVector(Ink,ink);
                blocks[i].SetVector(Bib,bib);
                blocks[i].SetVector(Iris,iris);
                renderers[i].SetPropertyBlock(blocks[i]);
            }
        }

        // Only the local cat uses the extra groom, while posing or in
        // photo mode. The coat at normal play distance stays unchanged.
        #if HUMMER_REVIEW
        internal bool HasGuardHairs=>Replacement!=null ? Replacement.FullCoat : hair!=null;
        #endif
        public void FineCoat(bool visible)
        {
            if(!visible)
            {
                if(hair)
                {
                    hair.enabled=false;
                    RuntimeAssets.Remove(hair.gameObject);
                    hair=null;
                }
                RuntimeAssets.Remove(guardHairs);
                guardHairs=null;
                return;
            }
            if(Replacement!=null)return;
            if(!CampusGame.CompactRenderer && !hair && SystemInfo.supports32bitsIndexBuffer)
            {
                var skin=renderers[0];
                var mesh=guardHairs=HummerHair.Read(data.Meshes[0]);
                hair=Child(nodes[0],mesh.name).gameObject.AddComponent<SkinnedMeshRenderer>();
                hair.sharedMesh=mesh;
                hair.sharedMaterial=skin.sharedMaterial;
                hair.bones=skin.bones;
                hair.rootBone=skin.rootBone;
                hair.localBounds=skin.localBounds;
                hair.quality=SkinQuality.Bone4;
                hair.receiveShadows=true;
                hair.shadowCastingMode=ShadowCastingMode.Off;
                hair.SetPropertyBlock(blocks[0]);
                hair.SetBlendShapeWeight(0,(1f-fullness)*100f);
            }
        }

        internal bool WearingScarf => Replacement!=null ? Replacement.WearingScarf : renderers[2].enabled;

        // Input follows the browser wardrobe's sRGB hex swatches.
        public void Scarf(bool visible,Color color)
        {
            if(Replacement!=null){Replacement.Scarf(visible,color);return;}
            renderers[2].enabled = visible;
            if (!visible) return;
            Color32 rgb = color;
            Color dye = color.linear;
            dye.a = rgb.r == 195 && rgb.g == 51 && rgb.b == 43 ? 0f : 1f;
            blocks[2].SetVector(Dye,dye);
            renderers[2].SetPropertyBlock(blocks[2]);
        }

        // 0 is the pressed groom, 1 is the full game coat. The loaded
        // sculpt and procedural locks use their own original displacements.
        public void Coat(float normalized)
        {
            float value = Mathf.Clamp01(normalized);
            if (value == fullness) return;
            if(Replacement!=null){fullness=value; Replacement.Coat(value); return;}
            var compact = studioMeshes ??= data.StudioMeshes();
            for (int i = 0; i < renderers.Length; i++)
            {
                if (!compact[i]) continue;
                var target = value == 1f ? data.Meshes[i] : compact[i];
                if (renderers[i].sharedMesh != target) renderers[i].sharedMesh = target;
                if (value < 1f) renderers[i].SetBlendShapeWeight(0,(1f-value)*100f);
            }
            fullness = value;
            if(hair)hair.SetBlendShapeWeight(0,(1f-value)*100f);
            blocks[1].SetVector(Lift,new Vector4(value*value,lastLift,0f,0f));
            renderers[1].SetPropertyBlock(blocks[1]);
        }

        void ReleaseStudio()
        {
            if(studioMeshes==null)return;
            foreach(var mesh in studioMeshes)RuntimeAssets.Remove(mesh);
            studioMeshes=null;
        }

        public void PortraitTail(bool profile) { tail.Enter(profile); }
        public void ExitPortrait()
        {
            Coat(1f);
            ReleaseStudio();
            if (!tail.Exit()) return;
            outgoing.Copy(current);
            transition=0f;
            blendTime=.18f;
        }

        static float Ramp(float a,float b,float t)
        {
            float x = Mathf.Clamp01((t-a)/(b-a));
            return x*x*(3f-2f*x);
        }

        float Gait(HummerPose target,string forward,string left,string right,int cycles)
        {
            float cycle = (phase%cycles)/cycles;
            var take = data.Takes[forward];
            take.Sample(target,cycle*take.Duration);
            // Only a gallop has a true flight phase. Measure it before
            // mixing, while the original supporting diagonal is still known.
            float flight=cycles==4 ? footing.Clearance(target.Joints) : 0f;
            if (Mathf.Abs(steering) < .0001f) return flight;
            var curved = data.Takes[steering > 0 ? left : right];
            curved.Sample(scratch,cycle*curved.Duration);
            float mix=Mathf.Min(1f,Mathf.Abs(steering)*10.65f/3.2f);
            if(cycles==4)flight=Mathf.Lerp(flight,footing.Clearance(scratch.Joints),mix);
            target.Mix(scratch,mix);
            return flight;
        }

        float Move(float speed,float turn,float dt)
        {
            if(pace<.002f && speed>=.002f)phase=turn>.0015f ? .804f : .304f;
            pace = initialized ? Mathf.Lerp(pace,speed,1f-Mathf.Exp(-22f*dt)) : speed;
            steering = initialized ? Mathf.Lerp(steering,turn,1f-Mathf.Exp(-17f*dt)) : turn;
            var idle = data.Takes["idle"];
            if (pace < .002f) { idle.Sample(current,clock); return 0f; }
            float rate = Mathf.Abs(steering)*10.65f;
            float drive = 1.193f+5.085f*Mathf.Min(.39f,pace)+1.54f*Mathf.Max(0,pace-.39f)
                -.415f*(1f-Ramp(.044f,.117f,pace));
            drive = Mathf.Max(drive,.778f+3.46f*Ramp(1.25f,5.55f,rate));
            drive = Mathf.Max(drive,(1f-Ramp(.078f,.193f,pace))*Mathf.Min(3.12f,.79f*rate));
            phase = (phase+dt*drive)%12f;
            const float trot = 3.4f/9.25f;
            if (pace < trot)
            {
                Gait(current,"walk","walkL","walkR",2);
                if (pace > .096f)
                {
                    Gait(band,"trot","trotL","trotR",3);
                    current.Mix(band,Ramp(.096f,trot,pace));
                }
                else if (pace < .075f)
                {
                    idle.Sample(scratch,clock);
                    current.Mix(scratch,1f-Ramp(.002f,.075f,pace));
                }
            }
            else
            {
                Gait(current,"trot","trotL","trotR",3);
                if (pace > .465f)
                {
                    float gap=Gait(band,"run","runL","runR",4);
                    float mix=Ramp(.465f,.887f,pace);
                    current.Mix(band,mix);
                    return gap*mix;
                }
            }
            return 0f;
        }

        HummerTake leadA,leadB;
        Vector2 heading;
        float leadWeight,leadTime;

        // Steer through the first half second on the same footprint as the
        // live motor. Heading is relative to the cat at the instant he stood.
        void Departure(Vector2 drive,bool sprint)
        {
            Vector3 f=transform.InverseTransformDirection(new Vector3(drive.x,0,drive.y));
            float angle=Mathf.Atan2(-f.x,f.z)*Mathf.Rad2Deg;
            float a=Mathf.Abs(angle);
            bool left=angle>0,run=sprint&&drive.sqrMagnitude>.36f;
            string slight=run?(left?"leaveRunLeft45":"leaveRunRight45"):(left?"leaveLeft45":"leaveRight45");
            string bend=run?(left?"leaveRunLeft90":"leaveRunRight90"):(left?"leaveLeft90":"leaveRight90");
            string back=run?(left?"leaveRunLeft165":"leaveRunRight165"):(left?"leaveLeft165":"leaveRight165");
            string low,high;
            if(a>90f)
            {
                low=bend;
                high=back;
                leadWeight=Ramp(90f,165f,a);
            }
            else if(a>45f)
            {
                low=slight;
                high=bend;
                leadWeight=Ramp(45f,90f,a);
            }
            else
            {
                float power=Mathf.Min(1,drive.magnitude)*(sprint?9.25f/3.4f:1f);
                low=power<.58f?"leaveSlow":power<1f?"leaveWalk":"leaveTrot";
                high=power<.58f?"leaveWalk":power<1f?"leaveTrot":"leaveRun";
                leadWeight=power<.58f?Ramp(.21f,.58f,power):power<1f?Ramp(.58f,1f,power):Ramp(1f,9.25f/3.4f,power);
                if(a>13f)
                {
                    low=leadWeight<.5f?low:high;
                    high=slight;
                    leadWeight=Ramp(14f,34f,a);
                }
            }
            leadA=data.Takes[low];
            leadB=data.Takes[high];
            heading=drive;
            leadTime=0;
        }

        // Enter the repeating stride on the same support diagonal as the
        // first half-step. Search one period once, before the crossfade.
        void MatchStride(HummerPose lead)
        {
            var take=data.Takes[pace<.224f?"walk":pace<.676f?"trot":"run"];
            int cycles=pace<.224f?2:pace<.676f?3:4;
            float best=float.PositiveInfinity;
            for(int i=0;i<24;i++)
            {
                float offset=i/24f;
                take.Sample(scratch,take.Duration*offset/cycles);
                float error=footing.Difference(lead.Joints,scratch.Joints);
                if(error<best) {best=error;phase=offset;}
            }
        }

        float LeaveSeat(float dt,float flight)
        {
            if(leadA==null)return flight;
            leadTime+=dt;
            float duration=leadA.Duration;
            if(leadTime>=duration) { leadA=null;return flight; }
            leadA.Sample(band,leadTime);
            leadB.Sample(scratch,leadTime);
            // Preserve the source footfall timing. Blending two grounded poses
            // with different stance paws must not turn them into a jump.
            float height=Mathf.Lerp(footing.Clearance(band.Joints),footing.Clearance(scratch.Joints),leadWeight);
            band.Mix(scratch,leadWeight);
            const float overlap=.27f;
            if(leadTime>=overlap && leadTime-dt<overlap) MatchStride(band);
            float mix=1f-Ramp(overlap,duration,leadTime);
            flight=Mathf.Lerp(flight,height,mix);
            current.Mix(band,mix);
            return flight;
        }

        // Seconds are local to the state. Support the motor aliases and the
        // individual physics phases, including the separate crest and landing.
        static string Phase(string state,ref float age)
        {
            switch (state)
            {
                case "jump": if (age < .083f) return "gather"; age -= .083f; return "rise";
                case "catch": if (age < .106f) return "reach"; age -= .106f; return "hang";
                case "climb": if (age < .328f) return "pull"; age -= .328f; return "crest";
                case "fullWash": return "fullGroom";
                default: return state ?? "";
            }
        }

        static bool Air(string name)
        {
            switch (name)
            {
                case "gather": case "rise": case "fall": case "reach": case "hang": case "pull":
                case "crest": case "slip": case "land": case "pounce": return true;
                default: return false;
            }
        }

        // Scene entry and the end photo also settle a transition across
        // several invisible samples. The camera only sees the last one.
        internal void Settle(string state,int samples,float dt)
        {
            for(int i=1;i<=samples;i++)Pose(state,0,0,0,dt,commitVisuals:i==samples);
        }

        public void Pose(string state,float age,float speed,float turn,float dt,Vector2 drive=default,bool sprint=false,Rect chair=default,bool commitVisuals=true)
        {
            if (initialized && dt <= 0f) return;
            dt = Mathf.Clamp(dt,0f,.08f);
            clock += dt;
            string name = Phase(state,ref age);
            // The motor can take over at any sample, including during the
            // diagonal weight transfer. Never queue a move behind a pose.
            if(name=="" && drive.sqrMagnitude<.0025f && speed<.001f && Mathf.Abs(turn)<.001f)
            {
                var stand=data.Takes["standFromSit"];
                if(previous==data.Takes["sit"] && previousAge>=1.65f)
                {
                    name="standFromSit";
                    age=dt;
                }
                else if(previous==stand && previousAge+dt<stand.Duration)
                {
                    name="standFromSit";
                    age=previousAge+dt;
                }
            }
            data.Takes.TryGetValue(name,out var take);
            if(take!=null)leadA=null;
            else if(leadA!=null&&((drive-heading).sqrMagnitude>.14f||drive.sqrMagnitude<.0025f))
            {
                // Blend away from the last rendered pose if the player stops or reverses.
                leadA=null;
                outgoing.Copy(current);
                transition=0f;
                blendTime=.11f;
            }
            else if(previous==data.Takes["sit"] && previousAge>=1.65f && drive.sqrMagnitude>.0025f)
                Departure(drive,sprint);
            if (initialized && take != previous)
            {
                outgoing.Copy(current);
                transition = 0f;
                // The automatic wash ends lying down. Preserve the resting
                // posture through loaf and nap instead of replaying a rise.
                bool settled = previous == data.Takes["fullGroom"] && previousAge >= 36.2f;
                bool tucked = previous == data.Takes["loaf"] && previousAge >= 1.3f;
                bool asleep = previous == data.Takes["nap"] && previousAge >= .7f;
                entry = settled && name == "loaf" ? 1.32f : tucked && name == "nap" ? .65f : 0f;
                blendTime = leadA!=null ? .045f : name=="standFromSit" ? .075f :
                    name=="gather" && Playable ? .092f : name=="rise" && Playable ? .052f : Air(name) ? .032f : asleep ? .46f : tucked || settled ? .34f :
                    name == "fullGroom" ? .39f : name == "roll" ? .095f : .16f;
            }
            previous = take;
            previousAge = age + entry;
            float flight=0f;
            if (take == null)
            {
                flight=Move(Mathf.Clamp01(speed),Mathf.Clamp(turn,-1f,1f),dt);
                flight=LeaveSeat(dt,flight);
            }
            else
            {
                take.Sample(current,previousAge);
                pace = steering = 0f;
            }
            if(name=="sit"||name=="standFromSit"||leadA!=null)
                footing.BalanceSeat(current.Joints,data.Tail+1);
            // Standing reactions keep the portrait tail behind the body.
            // A baked high tail would pass directly behind the ear mid-blink.
            bool standing = take == null || name == "idle" || name == "meow" || name == "purr";
            if (Playable && !tail.InStudio && standing && chair.width<=0)
            {
                carriage.Apply(current.Joints,data.Tail+1,transform,drive,turn,dt,take==null,Interest);
                current.Gaze.x+=carriage.Eyes.x;
                current.Gaze.y+=carriage.Eyes.y;
                tail.Carry(current.Joints,data.Tail+1,dt,speed,turn,clock,Interest.magnitude);
            }
            else { carriage.Reset(); tail.Relax(); }
            if(name=="sit" && PhoneLook>=0)
                carriage.AcknowledgePhone(current.Joints,ref current.Gaze,PhoneLook,PhoneAxis);
            tail.Studio(current.Joints,data.Tail+1,dt,speed < .001f && standing);
            bool fading = transition < blendTime;
            if (fading)
            {
                transition += dt;
                current.Mix(outgoing,1f-Ramp(0f,blendTime,transition));
            }
            if (fading || take == null) HummerTail.Restore(current.Joints,data.Tail+1);
            if(chair.width>0f)footing.Settle(transform,current.Joints,chair,state=="stretch",age);
            footing.Apply(transform,current.Joints,dt,take==null,pace>=.002f||drive.sqrMagnitude>.0025f,pace,flight);
            // Keep IK, gait, head tracking and transitions on the motor clock.
            // Plume velocity uses rendered transforms, so use the time between
            // commits for that solver and retain the last visible floor sample.
            sinceCommit+=dt;
            if(!commitVisuals){initialized=true;return;}
            for (int i = 0; i < nodes.Length; i++)
            {
                var joint = current.Joints[i];
                if(!ReferenceEquals(lidFrames[i],null))lidFrames[i].localPosition=joint.P;
                else if(i==6 || i==9)nodes[i].SetLocalPositionAndRotation(joint.P,HummerShape.Orbit(i-1)*joint.Q);
                else nodes[i].SetLocalPositionAndRotation(joint.P,joint.Q);
                nodes[i].localScale = joint.S;
            }
            if(Replacement!=null)
            {
                Replacement.Update(sinceCommit,name,previousAge,fading ? Ramp(0f,blendTime,transition) : 1f,current.Gaze);
                sinceCommit=0;
#if HUMMER_REVIEW
                FrameWrites.hero++;
#endif
                initialized=true;
                return;
            }
            blocks[0].SetVector(PriorFloor,initialized ? previousFloor : current.Whiskers);
            blocks[0].SetVector(Floor,current.Whiskers);
            previousFloor=current.Whiskers;
            renderers[0].SetPropertyBlock(blocks[0]);
#if HUMMER_REVIEW
            if(Playable)FrameWrites.hero++;else FrameWrites.residents++;
#endif
            if(hair && hair.enabled)hair.SetPropertyBlock(blocks[0]);
            // Pass only the orientation. The animated lids flatten the
            // eyes briefly during a blink, which must not shear the ray.
            Quaternion toHead=Quaternion.Inverse(head.rotation);
            blocks[1].SetVector(EyeFrame,new Vector4(toHead.x,toHead.y,toHead.z,toHead.w));
            blocks[1].SetVector(Eye,current.Gaze);
            blocks[1].SetVector(Floor,current.Whiskers);
            blocks[1].SetVector(Lift,new Vector4(fullness*fullness,lastLift,0f,0f));
            lastLift = fullness*fullness;
            plume.Update(transform,nodes,current,blocks[1],sinceCommit>.11f?0:sinceCommit);
            sinceCommit=0;
            renderers[1].SetPropertyBlock(blocks[1]);
            initialized = true;
        }

        void OnDestroy() => Dispose();

        public void Dispose()
        {
            if(data==null)return;
            RuntimeAssets.Remove(guardHairs);
            guardHairs=null;
            ReleaseStudio();
            Replacement?.Dispose();
            Replacement=null;
            data.Release();
            data=null;
        }
    }
}

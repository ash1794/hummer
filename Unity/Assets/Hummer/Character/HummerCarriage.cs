using UnityEngine;

namespace Hummer.Game
{
    // The gait library already turns the head. Guide that look towards the
    // stick heading, then let the hips follow the shoulders a few frames later.
    // The last joints of each hind leg stay in the authored contact frame.
    internal sealed class HummerCarriage
    {
        Vector3 straight;
        float gaze,trail,focus,curiosity,elevation,ear;
        internal Vector2 Eyes { get; private set; }
        bool following;

        public void Bind(HummerJoint[] pose)
        {
            straight=Quaternion.Inverse(pose[0].Q*pose[3].Q)*Vector3.forward;
        }
        public void Reset() { following=false; trail=focus=curiosity=elevation=ear=0; Eyes=Vector2.zero; }

        static void Swing(HummerJoint[] pose,int node,Vector3 centre,Quaternion q)
        {
            pose[node].P=centre+q*(pose[node].P-centre);
            pose[node].Q=q*pose[node].Q;
        }

        // Add to a freshly sampled sit. The near ear swivels on its own,
        // the eyes acquire the phone, then the neck catches up. Express
        // the turn relative to the authored head so it never doubles a nod.
        public void AcknowledgePhone(HummerJoint[] pose,ref Vector4 iris,float age,Vector3 axis)
        {
            float Ease(float a,float b)=>Mathf.SmoothStep(0,1,Mathf.InverseLerp(a,b,age));
            float release=1-Ease(2.11f,2.65f);
            if(release==0)return;
            // A swivel around the vertical alone disappears in the small
            // print. Tip the pinna out briefly while the muzzle is still.
            float flick=Ease(.59f,.76f)-Ease(.88f,1.19f);
            pose[5].Q=Quaternion.AngleAxis(-20*flick,Vector3.forward)*
                Quaternion.AngleAxis(31*flick,Vector3.up)*pose[5].Q;
            float eyes=Ease(.90f,1.01f)*release;
            float turn=Ease(1.19f,1.58f)*release;
            var look=pose[0].Q*pose[3].Q*straight;
            float yaw=Mathf.DeltaAngle(Mathf.Atan2(look.x,look.z)*Mathf.Rad2Deg,
                Mathf.Atan2(axis.x,axis.z)*Mathf.Rad2Deg);
            float pitch=(Mathf.Asin(axis.y)-Mathf.Asin(Mathf.Clamp(look.y,-1,1)))*Mathf.Rad2Deg;
            yaw=Mathf.Clamp(yaw,-36,36);
            pitch=Mathf.Clamp(pitch,-18,21);
            iris.x=Mathf.Lerp(iris.x,0,turn)-yaw*.00053f*(eyes-turn);
            iris.y=Mathf.Lerp(iris.y,0,turn)+pitch*.00029f*(eyes-turn);
            if(turn<=0)return;
            RotateNeck(pose,yaw*turn,pitch*turn);
        }

        static void RotateNeck(HummerJoint[] pose,float correction,float elevation)
        {
            var neck=pose[100].P;
            var inverse=Quaternion.Inverse(pose[0].Q);
            var up=inverse*Vector3.up;
            var tilt=Quaternion.AngleAxis(-elevation,inverse*Vector3.right);
            Swing(pose,3,neck,Quaternion.AngleAxis(correction,up)*tilt);
            Swing(pose,99,neck,Quaternion.AngleAxis(correction*.67f,up)*Quaternion.Slerp(Quaternion.identity,tilt,.64f));
            var ruff=Quaternion.AngleAxis(correction*.38f,up);
            Swing(pose,2,neck,ruff);
            Swing(pose,11,neck,ruff);
            Swing(pose,100,neck,Quaternion.AngleAxis(correction*.18f,up));
        }

        public void Apply(HummerJoint[] pose,int tail,Transform rig,Vector2 drive,float turn,float dt,bool ground,Vector3 interest)
        {
            if(!ground) { Reset(); return; }
            Vector3 up=Quaternion.Inverse(pose[0].Q)*Vector3.up;
            var look=pose[0].Q*pose[3].Q*straight;
            float authored=Mathf.Atan2(look.x,look.z)*Mathf.Rad2Deg;
            bool moving=drive.sqrMagnitude>.0025f;
            float angle=moving?Mathf.DeltaAngle(rig.eulerAngles.y,Mathf.Atan2(drive.x,drive.y)*Mathf.Rad2Deg):0;
            if(Mathf.Abs(angle)>177 && Mathf.Abs(turn)>.012f)angle=-Mathf.Sign(turn)*Mathf.Abs(angle);
            if(!following) { gaze=authored; following=true; }
            float target=Mathf.Clamp(angle*.80f,-46,46);
            // Keep normal head bobs on a straight line. Bleed out the last
            // steering sample before the body overtakes the gaze on a reversal.
            bool turning=moving && (Mathf.Abs(angle)>6 || Mathf.Abs(turn)>.07f);
            focus=Mathf.MoveTowards(focus,turning?1:0,dt*(turning?16:4));
            gaze=Mathf.MoveTowards(gaze,target,dt*425);
            float correction=Mathf.Clamp(Mathf.DeltaAngle(authored,gaze),-35,35)*focus;
            // A short look towards a nearby face leads the shoulders.
            // Keep the authored blink and breathing underneath the glance.
            Vector3 local=rig.InverseTransformDirection(interest);
            float amount=Mathf.Clamp01(interest.magnitude)*Mathf.SmoothStep(0,1,Mathf.InverseLerp(.08f,.55f,local.z))*
                (moving?.6f:1)*(1-focus);
            float wanted=Mathf.Clamp(Mathf.Atan2(local.x,local.z)*Mathf.Rad2Deg,-27,27);
            float lift=Mathf.Clamp(Mathf.Atan2(local.y,Mathf.Max(.01f,local.z))*Mathf.Rad2Deg,-7,16);
            // Eyes acquire the moving subject, then the near pinna and
            // the head. Fade this reaction out during a deliberate pivot.
            Eyes=Vector2.Lerp(Eyes,new Vector2(-wanted*.00029f,lift*.00029f)*amount,1-Mathf.Exp(-dt*24));
            ear=Mathf.Lerp(ear,wanted*amount,1-Mathf.Exp(-dt*12));
            pose[5].Q=Quaternion.AngleAxis(ear*(ear>0?.73f:.25f),Vector3.up)*pose[5].Q;
            pose[8].Q=Quaternion.AngleAxis(ear*(ear<0?.73f:.25f),Vector3.up)*pose[8].Q;
            float seek=1-Mathf.Exp(-dt*(moving?8:5));
            curiosity=Mathf.Lerp(curiosity,wanted*amount,seek);
            elevation=Mathf.Lerp(elevation,lift*amount,seek);
            correction+=curiosity;
            if(Mathf.Abs(correction)+Mathf.Abs(elevation)>.01f)
                RotateNeck(pose,correction,elevation);
            trail=Mathf.Lerp(trail,Mathf.Clamp(turn*21,-15,15),1-Mathf.Exp(-dt*13));
            if(Mathf.Abs(trail)<.02f)return;
            var hip=(pose[14].P+pose[28].P)*.5f;
            var pivot=Vector3.Lerp(hip,pose[101].P,.25f);
            Swing(pose,102,pivot,Quaternion.AngleAxis(trail*.7f,up));
            for(int j=0;j<10;j++)
            {
                var q=Quaternion.AngleAxis(trail*(1-Mathf.SmoothStep(0,1,j*.1f)),up);
                Swing(pose,14+j,pivot,q);
                Swing(pose,28+j,pivot,q);
            }
            var pelvis=Quaternion.AngleAxis(trail,up);
            for(int j=tail;j<=tail+28;j++)Swing(pose,j,pivot,pelvis);
        }
    }
}

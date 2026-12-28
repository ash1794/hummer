using UnityEngine;

namespace Hummer.Game
{
    // Work in head space so the landmarks move together on every take.
    // Interocular distance = .226. The coat was baked in body space and
    // the nose, mouth and vibrissae were authored on the head itself.
    internal static class HummerShape
    {
        const float Canthus=11.6f;
        static readonly Quaternion Left=Quaternion.AngleAxis(-Canthus,Vector3.forward);
        static readonly Quaternion Right=Quaternion.Inverse(Left);
        internal static Quaternion Orbit(int bone) => bone<7?Left:Right;

        static float Ease(float a,float b,float x)
        {
            float t=Mathf.Clamp01((x-a)/(b-a));
            return t*t*(3-2*t);
        }

        static Vector3 Face(Vector3 v)
        {
            float x=Mathf.Abs(v.x), side=Mathf.Sign(v.x);
            // Roll the bony rim with the lids. Feather into the bridge
            // and the outer cheek rather than shearing the whole face.
            float rx=x-.113f,ry=v.y-.018f;
            float orbit=Ease(.127f,.057f,Mathf.Sqrt(rx*rx+ry*ry))*Ease(.095f,.181f,v.z);
            float angle=Canthus*Mathf.Deg2Rad*orbit;
            float sin=Mathf.Sin(angle),cos=Mathf.Cos(angle);
            var p=new Vector3(side*(.113f+rx*cos+ry*sin),.018f+ry*cos-rx*sin,v.z);
            // Short nasal bridge, paired round whisker pads and a lower
            // chin. Shift the upper lip and leather by the same amount.
            float snout=Ease(.221f,.348f,v.z)*Ease(-.022f,-.106f,v.y);
            float pads=Ease(.169f,.292f,v.z)*Ease(-.042f,-.115f,v.y)*Ease(.21f,.12f,x);
            p.z-=.024f*snout;
            p.x+=.013f*side*pads*Ease(.026f,.08f,x);
            // Separate the left and right whisker pads from the tiny
            // central philtrum. The nose leather keeps its full relief.
            p.z+=.009f*pads*Ease(.012f,.063f,x)*Ease(-.208f,-.144f,v.y);
            p.y-=.006f*pads*Ease(.028f,.094f,x)*Ease(-.10f,-.156f,v.y);
            p.y-=.011f*Ease(-.142f,-.226f,v.y)*Ease(.04f,.206f,v.z);
            // Lower the outer locks and taper them towards the chin. Keep the
            // crown and the volume under his eyes, including with a wet coat.
            float cheek=Ease(.151f,.302f,x)*Ease(.098f,-.034f,v.y)*Ease(-.30f,-.14f,v.y);
            p.x-=side*.018f*cheek;
            p.y-=.029f*cheek;
            return p;
        }

        internal static Vector3 Coat(Vector3 p,Matrix4x4 head,Matrix4x4 rest)
        {
            if(p.z>.38f && p.y>.92f)
            {
                var local=head.MultiplyPoint3x4(p);
                float weight=Ease(.38f,.59f,p.z)*Ease(.925f,1.062f,p.y);
                p+=rest.MultiplyVector(Face(local)-local)*weight;
            }
            // Let the back flow into the haunch and the white flank fall
            // below the ribs. Leave the feet, spine length and tail root fixed.
            float flank=Ease(-.62f,-.27f,p.z)*Ease(.29f,.034f,p.z);
            float haunch=Ease(-.893f,-.638f,p.z)*Ease(-.12f,-.48f,p.z);
            float fold=Ease(-.39f,-.73f,p.z)*Ease(.54f,.895f,p.y);
            p.z-=.018f*fold;
            // Sweep the crown into the nape. This is a rest-space bend,
            // independent of the animated ears.
            float crest=Ease(1.303f,1.449f,p.y)*Ease(.37f,.61f,p.z)*Ease(.93f,.77f,p.z);
            p.y-=.008f*crest;
            p.z-=.022f*crest;
            p.y-=.034f*haunch*Ease(.844f,1.079f,p.y);
            p.y-=.026f*flank*Ease(.418f,.536f,p.y)*Ease(.86f,.63f,p.y);
            return p;
        }

        internal static Vector3 Detail(int bone,int other,float weight,Vector3 p)
        {
            // The mouth lining was packed in the blended head/jaw frame.
            // Sculpt it at rest, then return it to that same weighted frame
            // to keep it tucked under the lip until the jaw really opens.
            float jaw=bone==3?weight:other==3?1-weight:0;
            if(jaw>0)
            {
                var size=Vector3.one-new Vector3(.12f,.985f,.06f)*jaw;
                var rest=Vector3.Scale(p,size)+new Vector3(0,-.175f,.266f)*jaw;
                Vector3 d=Face(rest)-rest;
                return p+new Vector3(d.x/size.x,d.y/size.y,(d.z-.003f)/size.z);
            }
            if(bone==2 || bone>=110)return Face(p);
            return p;
        }
    }
}

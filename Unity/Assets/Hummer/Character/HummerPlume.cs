using UnityEngine;

namespace Hummer.Game
{
    // Same three damped fibre layers as src/plume.js. Baked anchor motion
    // carries the tail. Changes in world velocity additionally bend the tips.
    internal sealed class HummerPlume
    {
        const int Anchors = 29;
        static readonly int OldFlow = Shader.PropertyToID("_OldPlumeFlow");
        static readonly int OldLinks = Shader.PropertyToID("_OldPlumeRotation");
        static readonly int OldFloor = Shader.PropertyToID("_OldWhiskers");
        static readonly int Flow = Shader.PropertyToID("_PlumeFlow");
        static readonly int Links = Shader.PropertyToID("_PlumeRotation");
        static readonly Vector3[] layer = {
            new Vector3(16.5f,.52f,1.14f), new Vector3(24f,.56f,.78f), new Vector3(37f,.67f,.28f)
        };
        readonly int start;
        readonly Vector4[] springs = new Vector4[3];
        readonly Vector3[] old = new Vector3[Anchors], mean = new Vector3[Anchors];
        readonly Vector3[] bend = new Vector3[Anchors*3], speed = new Vector3[Anchors*3];
        readonly Vector4[] forces = new Vector4[Anchors*3], rotations = new Vector4[Anchors];
        Vector3 origin;
        Vector4 previousFloor;
        float scale;
        internal HummerPlume(int first) { start = first; }

        internal void Update(Transform root,Transform[] nodes,HummerPose pose,MaterialPropertyBlock block,float dt)
        {
            float size = Mathf.Max(.001f,Mathf.Abs(root.lossyScale.x));
            bool reset = dt <= 0f || !Mathf.Approximately(size,scale)
                || (origin-root.position).magnitude > Mathf.Max(.6f,dt*16f);
            if (!reset)
            {
                block.SetVectorArray(OldFlow,forces);
                block.SetVectorArray(OldLinks,rotations);
                block.SetVector(OldFloor,previousFloor);
            }
            previousFloor = pose.Whiskers;
            origin = root.position;
            scale = size;
            float response = 1f-Mathf.Exp(-14f*dt);
            for (int j = 0; j < 3; j++)
            {
                float w = layer[j].x, a = w*layer[j].y, b = Mathf.Sqrt(w*w-a*a);
                float e = Mathf.Exp(-a*dt), c = e*Mathf.Cos(b*dt), k = e*Mathf.Sin(b*dt)/b;
                springs[j] = new Vector4(c+a*k,k,-w*w*k,c-a*k);
            }
            for (int i = 0; i < Anchors; i++)
            {
                var node = nodes[start+i];
                Vector3 p = node.position;
                Quaternion rotation = pose.Joints[start+i].Q;
                rotations[i] = new Vector4(rotation.x,rotation.y,rotation.z,rotation.w);
                Vector3 load = Vector3.zero;
                if (reset) mean[i] = Vector3.zero;
                else
                {
                    var v = (p-old[i])/(dt*size);
                    load = (mean[i]-v)*(.25f*response/(14f*dt)) - v*.036f;
                    load /= Mathf.Sqrt(1f+1.25f*load.sqrMagnitude);
                    mean[i] += (v-mean[i])*response;
                }
                old[i] = p;
                Quaternion inverse = Quaternion.Inverse(node.rotation);
                for (int j = 0; j < 3; j++)
                {
                    int k = i*3+j;
                    if (reset) bend[k] = speed[k] = Vector3.zero;
                    var spring = springs[j];
                    var delta = bend[k]-load;
                    bend[k] = load+delta*spring.x+speed[k]*spring.y;
                    speed[k] = delta*spring.z+speed[k]*spring.w;
                    var local = inverse*(bend[k]*layer[j].z);
                    forces[k] = new Vector4(-local.x,local.y,local.z,0);
                }
            }
            if (reset)
            {
                block.SetVectorArray(OldFlow,forces);
                block.SetVectorArray(OldLinks,rotations);
                block.SetVector(OldFloor,previousFloor);
            }
            block.SetVectorArray(Flow,forces);
            block.SetVectorArray(Links,rotations);
        }
    }
}

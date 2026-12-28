using System;
using UnityEngine;

namespace Hummer.Game
{
    // The source of these coordinates is Unity/Export/adventure.mjs. World
    // positions are reflected once, on export. Saved positions stay in the
    // original physical coordinate system so older checkpoints can migrate.
#pragma warning disable 0649
    [Serializable] internal sealed class AdventureData
    {
        [Serializable] public class Bounds { public float west,east,north,south; }
        [Serializable] public class Landmark { public string name; public float x,z; }
        [Serializable] public class Street { public float x,z,u,v,width; }
        [Serializable] public class Grid { public int w,h; public float size; public string cells; }
        [Serializable] public class Site
        {
            public Vector3 at;
            public string name;
            public float w,d;

            public float Gap(Vector3 p)
            {
                float dx=Mathf.Max(0,Mathf.Abs(p.x-at.x)-w*.5f);
                float dz=Mathf.Max(0,Mathf.Abs(p.z-at.z)-d*.5f);
                return Mathf.Sqrt(dx*dx+dz*dz);
            }

            public bool Contains(Vector3 p,float margin=0f) =>
                Mathf.Abs(p.x-at.x)<w*.5f+margin && Mathf.Abs(p.z-at.z)<d*.5f+margin;
        }
        [Serializable] public class Move
        {
            public string id,label,key;
            public float scoreAt,inviteAt,duration;
            public bool rest;
        }
        [Serializable] public class Clip { public string action; public float time; }
        [Serializable] public class Friend
        {
            public string name,area,detail,action,ask,reply;
            public int variant,coat,flank,ink,bib,iris;
            public float pace,sleep,scale,yaw,angle;
            public bool sprawl,approach,ledge;
            public Vector3 at,foot,seat;
            public Vector3[] road,other;
            public Clip[] rest,idle,hello,answer;
        }
        [Serializable] public class Wing
        {
            public string name,area;
            public Vector3 at;
            public float height,speed,hue,offset;
        }
        [Serializable] public class Insect { public Vector3[] vertices,uv; public int[] indices; }
        [Serializable] public class Person { public string seat; public int style; public Vector3 at; public float yaw; }
        [Serializable] public class Route { public int[] ids; public Vector3 a,b; public float start,pace,chatFor; }
        [Serializable] public class Spot { public Vector3 at; public string action,text; public float radius; }
        [Serializable] public class Book { public Vector3 at; public float yaw; }
        [Serializable] public class Room
        {
            public string slug,name,area;
            public float gap,nx,nz;
            public Vector3 at,door;
            public Spot[] spots;
            public Book[] books;
            public Person[] people;

            public bool Near(Vector3 p)
            {
                var q=p-door;
                float depth=q.x*nx+q.z*nz;
                return p.y<(slug=="library"?1.54f:.69f) && depth>-.63f && depth<gap+1.42f
                    && Mathf.Abs(q.x*nz-q.z*nx)<2.94f;
            }
        }

        public int version,baseCoat;
        public float plan,reach,shelfYaw;
        public Vector3 spawn,stage;
        public Bounds limit;
        public Move[] moves;
        public Friend[] friends;
        public Site shelf,field,pool;
        public Site[] perches,benches;
        public Wing[] wings;
        public Insect insect;
        public Route[] routes;
        public Person[] guests;
        public Grid grid;
        public Street[] paths;
        public Landmark[] landmarks;
        public Room[] rooms;

        static AdventureData map;
        public static AdventureData Load()
        {
            if (map!=null) return map;
            var text=Resources.Load<TextAsset>("CampusAdventure");
            if (text==null) throw new InvalidOperationException("Run Unity/Export/adventure.mjs to export the campus first.");
            var data=JsonUtility.FromJson<AdventureData>(text.text);
            if (data==null || data.version!=1 || data.friends?.Length!=5 ||
                data.wings?.Length!=30 || data.perches?.Length!=6 || data.rooms?.Length!=6)
                throw new InvalidOperationException("Invalid CampusAdventure.json. Re-export the campus.");
            return map=data;
        }

        public Move Find(string id)
        {
            foreach (var move in moves) if (move.id==id) return move;
            return null;
        }

        public int RoomIndex(string slug)
        {
            for (int i=0;i<rooms.Length;i++) if (rooms[i].slug==slug) return i;
            return -1;
        }

        public string AreaAt(Vector3 p)
        {
            float x=2*(p.x-field.at.x)/field.w, z=2*(p.z-field.at.z)/field.d;
            if (x*x+z*z<=1) return "Sunken Field";
            string name="";
            float nearest=float.PositiveInfinity;
            foreach (var mark in landmarks)
            {
                float dx=p.x-mark.x,dz=p.z-mark.z;
                float d=dx*dx+dz*dz;
                if (d<nearest) { nearest=d; name=mark.name; }
            }
            return name;
        }

        public bool Grass(Vector3 p,float ground)
        {
            if (pool.Contains(p) || p.y>ground+.09f || Distance(p,stage)<12.8f*plan) return false;
            foreach (var s in paths)
            {
                float dx=s.u-s.x,dz=s.v-s.z,x=p.x-s.x,z=p.z-s.z;
                float t=Mathf.Clamp01((x*dx+z*dz)/(dx*dx+dz*dz));
                x-=t*dx;
                z-=t*dz;
                // The torso can be over the lawn with both paws still on the kerb.
                float edge=s.width*.5f+.38f;
                if (x*x+z*z<edge*edge) return false;
            }
            return true;
        }

        public int PerchAt(Vector3 p)
        {
            for (int i=0;i<perches.Length;i++)
                if (Mathf.Abs(perches[i].at.y-p.y)<=.075f && perches[i].Contains(p,.15f)) return i;
            return -1;
        }

        public static float Distance(Vector3 p,Vector3 q)
        {
            float x=p.x-q.x,z=p.z-q.z;
            return Mathf.Sqrt(x*x+z*z);
        }
        public static float Bearing(Vector3 p,Vector3 q) => Mathf.Atan2(q.x-p.x,q.z-p.z);
        public static float Wrap(float angle) => Mathf.Atan2(Mathf.Sin(angle),Mathf.Cos(angle));
        public static float Ease(float t) { t=Mathf.Clamp01(t); return t*t*(3-2*t); }
        public static float Damp(float v,float target,float rate,float dt) => v+(target-v)*(1-Mathf.Exp(-rate*dt));
        public static Color RGB(int hex) => new Color((hex>>16)/255f,((hex>>8)&255)/255f,(hex&255)/255f);
    }
#pragma warning restore 0649
}

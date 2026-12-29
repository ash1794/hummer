using UnityEngine;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    // No input device, progression, random global state or clock. Practice
    // and scored outings advance the same target under the same wind.
    internal sealed class LeafChase
    {
        internal enum Contact { None, Rustle, Flush, Pin, Short, Past, Wide, High }
        internal const float Radius=5.2f, Reach=1.02f, Paw=.24f, AirTime=.49f;
        const float Scatter=1.63f;
        Vector2 centre,from,side;
        float time,span,rest,bend,cooldown,flight,pinned;
        bool armed,tease;
        int gust,difficulty;
        internal Vector2 At { get; private set; }
        internal Vector2 Next { get; private set; }
        internal float Height { get; private set; }
        internal bool Drifting => time<span;
        internal bool Warning => !Drifting && rest<.57f && pinned<=0;
        internal bool Pinned => pinned>0;
        internal bool CanCall => cooldown<=0 && !armed && !Pinned;
        internal bool InFlight => armed;
        internal float Progress => Drifting ? time/span : 1;
        internal Vector2 Direction => new Vector2(side.y,-side.x);

        internal static Vector2 Flat(Vector3 p) => new Vector2(p.x,p.z);
        internal static Vector2 Head(float yaw) => new Vector2(Sin(yaw),Cos(yaw));

        internal void Reset(Vector3 anchor,int level,int seed)
        {
            centre=from=At=Next=Flat(anchor);
            side=Vector2.right;
            gust=seed&1023;
            difficulty=Clamp(level,0,4);
            time=span=cooldown=flight=pinned=Height=0;
            armed=tease=false;
            rest=level==0?5.5f:2.8f;
        }

        static Vector2 Rotate(Vector2 v,float angle) =>
            new Vector2(v.x*Cos(angle)-v.y*Sin(angle),v.y*Cos(angle)+v.x*Sin(angle));

        void Lift(Vector2 player,Vector2 ahead,bool called,bool escaped)
        {
            ++gust;
            // On a pin, keep the next leaf near the player's forward arc.
            // Near a boundary, curl toward the patch instead of a wall.
            float sign=(gust&1)==0?1:-1;
            Vector2 source=At;
            Vector2 radial=source-player;
            Vector2 direction=escaped && radial.sqrMagnitude>.01f?radial.normalized:ahead;
            float turn=.28f+.34f*(.5f+.5f*Sin(gust*1.79f))+.09f*difficulty;
            var target=player+Rotate(direction,turn*sign)*(3.85f+.48f*Sin(gust*.87f));
            if(called)
            {
                target=player+ahead*3.7f;
                cooldown=3.4f;
            }
            else if((player-centre).sqrMagnitude>49)
                target=centre+Rotate(ahead,sign*1.27f)*2.6f;
            target=centre+Vector2.ClampMagnitude(target-centre,Radius);
            if(!called && ((target-source).sqrMagnitude<3.5f || (target-player).sqrMagnitude<6.25f))
            {
                // Sweep sideways if the player has driven it to the edge.
                var across=Rotate(direction,1.38f*sign);
                target=centre+Vector2.ClampMagnitude(player+across*4.1f-centre,Radius);
                if((target-player).sqrMagnitude<6.25f)
                    target=player+Vector2.ClampMagnitude(centre-player,4.1f);
            }
            from=source;
            Next=target;
            var delta=Next-from;
            side=new Vector2(-delta.y,delta.x).normalized;
            time=0;
            span=Clamp(delta.magnitude*.205f+.58f,.85f,2.45f);
            bend=sign*(called?.38f:.55f+.21f*difficulty);
            tease=!called&&difficulty>=2&&(gust%3==1||difficulty>=4);
            if(tease)span+=.52f;
            rest=called?2.6f:2.45f+.38f*Cos(gust*1.34f)-.19f*difficulty;
        }

        Vector2 Position(float u)
        {
            if(u>=1)return Next;
            // A late curl briefly reverses the leaf without an instantaneous
            // change of its velocity or a change in its final landing place.
            float arc=Sin(PI*u);
            float t=u*u*(3-2*u);
            if(tease)t+=.19f*arc*Sin(PI*3*u);
            Vector2 p=Vector2.LerpUnclamped(from,Next,t)+side*(arc* bend*(tease?Cos(PI*2*u):1));
            return centre+Vector2.ClampMagnitude(p-centre,Radius+.55f);
        }

        // A limited assist shortens a well-aimed leap. The motor still owns
        // every inch of travel, including short landings and obstruction.
        internal Vector2 Aim(Vector2 player,float yaw)
        {
            if(Pinned || armed)return Vector2.zero;
            var delta=(Drifting?Position((time+AirTime)/span):At)-player;
            if(delta.sqrMagnitude<2.4f*2.4f || delta.sqrMagnitude>5.25f*5.25f)return Vector2.zero;
            var dir=Head(yaw);
            if(Vector2.Dot(delta.normalized,dir)<.9063f)return Vector2.zero;
            return delta;
        }

        internal Contact Step(float dt,Vector2 player,float yaw,bool launch,bool call,
            bool airborne,bool landed,bool interrupted,bool contactPossible)
        {
            cooldown=Max(0,cooldown-dt);
            var ahead=Head(yaw);
            if(interrupted)armed=false;
            if(launch && airborne && !interrupted && !Pinned && !armed)
            {
                armed=true;
                flight=0;
            }
            if(armed && (flight+=dt)>.8f)armed=false;
            if(Pinned)
            {
                pinned-=dt;
                if(pinned>0)return Contact.None;
                Lift(player,ahead,false,false);
                return Contact.Rustle;
            }
            if(call && CanCall && !airborne && !interrupted)
            {
                Lift(player,ahead,true,false);
                return Contact.Flush;
            }
            var result=Contact.None;
            if(Drifting)
            {
                time=Min(span,time+dt);
                float u=time/span;
                At=Position(u);
                Height=Sin(PI*u)*(.22f+.09f*difficulty+.12f*Cos(u*PI*4));
                if(!Drifting)Height=0;
            }
            else
            {
                rest-=dt;
                // A patient crouch holds the last part of a rest. A sprint
                // through the leaf stirs it up without scoring a pin.
                bool tooClose=!armed && !airborne && (At-player).sqrMagnitude<Scatter*Scatter;
                if(tooClose || (rest<=0 && !armed))
                {
                    Lift(player,ahead,false,tooClose);
                    result=Contact.Rustle;
                }
            }
            if(!armed)return result;
            if(!airborne && !landed)armed=false;
            if(!landed || airborne)return result;
            armed=false;
            var delta=At-player-ahead*Paw;
            if(!contactPossible || Height>.39f)return Contact.High;
            if(delta.sqrMagnitude<=Reach*Reach)
            {
                time=span;
                Height=0;
                pinned=.46f;
                return Contact.Pin;
            }
            float forward=Vector2.Dot(delta,ahead);
            return forward>.82f?Contact.Short:forward<-.82f?Contact.Past:Contact.Wide;
        }
    }
}

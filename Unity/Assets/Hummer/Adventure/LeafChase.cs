using UnityEngine;
using static UnityEngine.Mathf;

namespace Hummer.Game
{
    // No input device, progression, random global state or clock. Practice
    // and scored outings advance the same target under the same wind.
    internal sealed class LeafChase
    {
        internal enum Contact { None, Rustle, Flush, Pin, Short, Past, Wide, High }
        internal const float Radius=5.2f, Reach=1.02f, Paw=CampusMotor.PouncePaw, AirTime=30f/60f;
        internal const float Scatter=1.63f;
        Vector2 centre,from,side;
        float time,span,rest,bend,cooldown,flight,pinned,fromHeight;
        LeafRound.Air wind;
        bool first;
        bool armed,tease;
        int gust,difficulty;
        internal Vector2 At { get; private set; }
        internal Vector2 Next { get; private set; }
        internal float Height { get; private set; }
        internal bool Drifting => time<span;
        internal bool Warning => !Drifting && rest<.57f && pinned<=0;
        internal bool Pinned => pinned>0;
        internal bool CanCall => Drifting && cooldown<=0 && !armed && !Pinned;
        internal bool InFlight => armed;
        internal bool Crossing(Vector2 player) => Drifting && (Next-player).sqrMagnitude>5.25f*5.25f;
        internal float Progress => Drifting ? time/span : 1;
        internal Vector2 Direction => new Vector2(side.y,-side.x);

        internal static Vector2 Flat(Vector3 p) => new Vector2(p.x,p.z);
        internal static Vector2 Head(float yaw) => new Vector2(Sin(yaw),Cos(yaw));

        internal void Reset(Vector3 anchor,int level,int seed,LeafRound.Air air=LeafRound.Air.Breeze)
        {
            centre=from=At=Next=Flat(anchor);
            side=Vector2.right;
            gust=seed&1023;
            wind=air;
            first=level==0 && wind==LeafRound.Air.Breeze;
            difficulty=Clamp(level,0,4);
            time=span=cooldown=flight=pinned=Height=0;
            armed=tease=false;
            rest=level==0?5.5f:2.8f;
        }

        static Vector2 Rotate(Vector2 v,float angle) =>
            new Vector2(v.x*Cos(angle)-v.y*Sin(angle),v.y*Cos(angle)+v.x*Sin(angle));

        const float CallRange=3.7f;
        internal bool HasRoom(Vector2 player) => (centre-player).sqrMagnitude <= (Radius+CallRange)*(Radius+CallRange);

        // At the boundary, choose the nearer intersection of the reachable
        // circle and the patch. Clamping to the edge can waste the only
        // redirect by dropping the leaf directly underneath the cat.
        Vector2 Redirect(Vector2 player,Vector2 ahead)
        {
            var aim=player+ahead*CallRange;
            if((aim-centre).sqrMagnitude<=Radius*Radius)return aim;
            var inward=centre-player;
            float d=inward.magnitude;
            inward/=d;
            float projection=Clamp((d*d+CallRange*CallRange-Radius*Radius)/(2*d*CallRange),-1,1);
            Vector2 across=new Vector2(-inward.y,inward.x);
            if(Vector2.Dot(across,ahead)<0)across=-across;
            return player+(inward*projection+across*Sqrt(Max(0,1-projection*projection)))*CallRange;
        }

        bool CarriesAcross(bool fromPaws)
        {
            bool lateral=wind==LeafRound.Air.Crosswind;
            if(difficulty<2 && wind==LeafRound.Air.Breeze)return false;
            // A later gust can sweep a just-released leaf to the other
            // side. Ordinary lifts can still bring it back within reach.
            if(fromPaws && difficulty>=2 && ((gust&1)==0 || lateral))return true;
            return gust%3==0 || (lateral && gust%3==2);
        }

        void Lift(Vector2 player,Vector2 ahead,bool called,bool escaped,bool fromPaws=false)
        {
            ++gust;
            // On a pin, keep the next leaf near the player's forward arc.
            // Near a boundary, curl toward the patch instead of a wall.
            float sign=(gust&1)==0?1:-1;
            Vector2 source=At;
            Vector2 radial=source-player;
            Vector2 direction=escaped && radial.sqrMagnitude>.01f?radial.normalized:ahead;
            float turn=.28f+.34f*(.5f+.5f*Sin(gust*1.79f))+.09f*difficulty;
            // The first release stays in a portrait field of view. A breeze
            // rewards getting ahead, a crosswind favours cutting across, and
            // a swirl sends the leaf back through its own path.
            if(first)turn=.34f;
            else if(wind==LeafRound.Air.Crosswind)turn+=.31f;
            first=false;
            var target=player+Rotate(direction,turn*sign)*(3.85f+.48f*Sin(gust*.87f));
            if(called)
            {
                target=Redirect(player,ahead);
                cooldown=3.4f;
            }
            else if((player-centre).sqrMagnitude>49)
                target=centre+Rotate(ahead,sign*1.27f)*2.6f;
            else if(!escaped && CarriesAcross(fromPaws) && (player-centre).sqrMagnitude>1.54f)
            {
                // Carry the leaf across the patch. The player can meet it
                // while low, step into range after it lands, or spend a call.
                // A quiet opening and a failed approach still get short hops.
                var across=Rotate((centre-player).normalized,sign*(wind==LeafRound.Air.Crosswind?.73f:.46f));
                target=player+across*(6.53f+.82f*Sin(gust*1.53f));
            }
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
            fromHeight=Height;
            Next=target;
            var delta=Next-from;
            side=new Vector2(-delta.y,delta.x).normalized;
            time=0;
            span=Clamp(delta.magnitude*.205f+.58f,.85f,2.45f);
            bend=sign*(called?.38f:.55f+.21f*difficulty);
            if(!called && wind==LeafRound.Air.Crosswind)bend*=1.29f;
            tease=!called&&(wind==LeafRound.Air.Eddy || (difficulty>=2&&(gust%3==1||difficulty>=4)));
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

        float Altitude(float u) => u>=1?0:Max(0,fromHeight*(1-u)*(1-u)+
            Sin(PI*u)*(.22f+.09f*difficulty+.12f*Cos(u*PI*4)));

        // A limited assist shortens a well-aimed leap. The motor still owns
        // every inch of travel, including short landings and obstruction.
        internal Vector2 Aim(Vector2 player,float yaw)
        {
            if(Pinned || armed)return Vector2.zero;
            float t=Drifting?(time+AirTime)/span:1;
            if(Altitude(t)>.39f)return Vector2.zero;
            var delta=(Drifting?Position(t):At)-player;
            if(delta.sqrMagnitude<Scatter*Scatter || delta.sqrMagnitude>5.25f*5.25f)return Vector2.zero;
            // The old fixed cone lit impossible diagonal leaps at its far
            // corners and rejected short ones the same paws could reach.
            // Predict the remaining miss after the motor's one steering
            // correction. Leave a margin for the discrete landing tick.
            float distance=delta.magnitude;
            float dot=Vector2.Dot(delta,Head(yaw))/distance;
            if(dot<.848048f)return Vector2.zero; // Never target beyond 32 degrees.
            float residual=Max(0,Acos(Clamp(dot,-1,1))-CampusMotor.PounceTurn);
            float travel=Min(distance,Paw+CampusMotor.PounceLimit*(AirTime-.012f));
            float miss2=distance*distance+travel*travel-2*distance*travel*Cos(residual);
            const float tolerance=Reach-.08f;
            if(miss2>tolerance*tolerance)return Vector2.zero;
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
                At=Vector2.Lerp(from,Next,SmoothStep(0,1,(.46f-pinned)/.14f));
                if(pinned>0)return Contact.None;
                Lift(player,ahead,false,false,fromPaws:true);
                return Contact.Rustle;
            }
            if(call && CanCall && !airborne && !interrupted && HasRoom(player))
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
                Height=Altitude(u);
            }
            else
            {
                rest-=dt;
                // A committed pounce holds the last part of a rest. A sprint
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
                // Keep the leaf under the front paws until it lifts again.
                from=At;
                Next=centre+Vector2.ClampMagnitude(player+ahead*.39f-centre,Radius+.55f);
                Height=0;
                pinned=.46f;
                return Contact.Pin;
            }
            float forward=Vector2.Dot(delta,ahead);
            return forward>.82f?Contact.Short:forward<-.82f?Contact.Past:Contact.Wide;
        }
    }
}

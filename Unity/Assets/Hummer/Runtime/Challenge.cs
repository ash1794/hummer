using System;
using System.Globalization;

namespace Hummer.Game
{
    // Fragments describe a target only. They never modify the local score,
    // clothing, currency, or the adventure save.
    public readonly struct Challenge
    {
        public readonly bool IsClass;
        public readonly int Value, Tenths;
        public bool IsChain => !IsClass && Value > 0;
        Challenge(bool late, int value, int tenths=0)
        {
            IsClass=late;
            Value=value;
            Tenths=tenths;
        }

        static bool Number(string text,int limit,out int result)
        {
            result=0;
            if(text.Length==0||text[0]=='0')return false;
            foreach(char c in text)
            {
                if(c<'0'||c>'9')return false;
                result=result*10+(c-'0');
                if(result>limit)return false;
            }
            return true;
        }

        public static Challenge Read(string location)
        {
            if(string.IsNullOrEmpty(location))return default;
            int at=location.IndexOf('#');
            if(at<0||location.Length-at>11)return default;
            string hash=location.Substring(at);
            if(hash.StartsWith("#beat=",StringComparison.Ordinal)&&Number(hash.Substring(6),9999,out int score))
                return new Challenge(false,score);
            if(hash.Length<7||!hash.StartsWith("#late=",StringComparison.Ordinal)||hash[6]<'0'||hash[6]>'8')return default;
            int n=hash[6]-'0';
            if(hash.Length==7)return new Challenge(true,n,450);
            if(n==8&&hash[7]=='-'&&Number(hash.Substring(8),450,out int time))return new Challenge(true,n,time);
            return default;
        }

        public string Invitation => IsClass
            ? (Value==8?"Beat 8 photos in "+(Tenths*.1f).ToString("F1",CultureInfo.InvariantCulture)+"s":
                "Can you beat "+Value+" of 8 photos?")
            : IsChain?"Beat a "+Value+" coin combo.":"";

        public string Compare(int value,int tenths=0)
        {
            int d=value.CompareTo(Value);
            if(d==0&&IsClass&&value==8)d=Tenths.CompareTo(tenths);
            return d>0?"Challenge won":d==0?"It’s a tie":"Try again";
        }
    }
}

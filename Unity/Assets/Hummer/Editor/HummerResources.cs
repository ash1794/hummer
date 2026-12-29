using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace Hummer.Game.Editor
{
    internal static class HummerResources
    {
        static string Missing(Func<Type,string,bool> loaded)
        {
            foreach(string key in new[]{"Campus","CampusAdventure","CampusGround","HummerStudents","HummerHero","HummerCoat","HummerHairs",
                "FittedSurface","FittedTargets","FittedElastic","FittedFans","FittedLocks",
                "Room-library","Room-lecture","Room-student","Room-auditorium","Room-dining","Room-commons",
                "CatActions","ThirdPartyNotices","PlayerNotices","Cover","Portrait","Journal"})
                if(!loaded(typeof(TextAsset),key))return "Missing data "+key;
            foreach(string key in new[]{"HummerWing","FittedAlbedo","FittedNormal"})
                if(!loaded(typeof(Texture2D),key))return "Missing image "+key;
            foreach(string key in new[]{"Reading","Heading","Display","Slant"})
                if(!loaded(typeof(Font),key))return "Missing type "+key;
            foreach(string key in new[]{"garden","golden-hour","purr",
                "mew0","mew1","mew2","mew3","mew4","mew5","mew6","mew7","mew8","mew9"})
                if(!loaded(typeof(AudioClip),key))return "Missing sound "+key;
            foreach(string key in new[]{"Daylight","StudioFloor","Print","Grounding","HummerFur","HummerCampus",
                "FittedSkin","FittedCoat","FittedWhiskers",
                "CampusPawprints","CampusLeaf","CampusSunwing","ClassFabric","ClassGround"})
                if(!loaded(typeof(Shader),key))return "Missing runtime shader "+key;
            return null;
        }

        internal static void Verify(bool testOmissions)
        {
            int required=0;
            string missing=Missing((type,key)=>{required++;return Resources.Load(key,type);});
            if(missing!=null)throw new InvalidOperationException(missing);
            if(!testOmissions)return;

            // Use the imported assets as an independent inventory. Withhold each
            // typed key from the same check without moving files or reimporting.
            const string folder="/Resources/";
            var checkedKeys=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach(string guid in AssetDatabase.FindAssets("",new[]{"Assets/Hummer"}))
            {
                string path=AssetDatabase.GUIDToAssetPath(guid);
                int at=path.LastIndexOf(folder,StringComparison.Ordinal);
                if(at<0)continue;
                var kind=AssetDatabase.GetMainAssetTypeAtPath(path);
                if(kind!=typeof(TextAsset)&&kind!=typeof(Texture2D)&&kind!=typeof(Font)&&
                   kind!=typeof(AudioClip)&&kind!=typeof(Shader))continue;
                string name=path.Substring(at+folder.Length);
                name=name.Substring(0,name.Length-Path.GetExtension(name).Length);
                if(!checkedKeys.Add(name))throw new InvalidOperationException("Duplicate runtime resource "+name);
                string error=Missing((type,key)=>type!=kind||key!=name);
                if(error==null||!error.EndsWith(" "+name,StringComparison.Ordinal))
                    throw new InvalidOperationException("Unchecked "+kind.Name+" resource "+name);
            }
            if(checkedKeys.Count!=required)throw new InvalidOperationException("Incomplete runtime resource inventory.");
            Debug.Log("HUMMER_RESOURCE_OMISSIONS "+checkedKeys.Count);
        }
    }
}

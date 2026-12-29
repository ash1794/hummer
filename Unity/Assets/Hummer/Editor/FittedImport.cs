using System;
using UnityEditor;
using UnityEngine;

namespace Hummer.Game.Editor
{
    internal sealed class FittedImport : AssetPostprocessor
    {
        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/Hummer/Fitted/Resources/Fitted",StringComparison.Ordinal)) return;
            var importer=(TextureImporter)assetImporter;
            importer.sRGBTexture=!assetPath.EndsWith("Normal.png",StringComparison.Ordinal);
            importer.alphaSource=TextureImporterAlphaSource.None;
            importer.maxTextureSize=2048;
            importer.textureCompression=TextureImporterCompression.Uncompressed;
            importer.mipmapEnabled=true;
            importer.filterMode=FilterMode.Trilinear;
            importer.anisoLevel=3;
            importer.wrapMode=TextureWrapMode.Clamp;
        }
    }
}

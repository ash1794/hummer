using System;
using UnityEditor;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Hummer.Game.Editor
{
    /// <summary>Configures a generated, saved URP 17.7 asset. Save it again after configuration.</summary>
    public static class UpscaleSetup
    {
        // These are the stable IDs used by URP 17.7. Keep Windows entries even when
        // authoring on a Mac. The player checks registration and device support.
        static readonly (string id, string label, string qualityField, string preset)[] Order =
        {
            ("nvidia.dlss4", "Deep Learning Super Sampling 4", "m_DLSSQualityMode", "MaximumQuality"),
            ("amd.fsr3", "FidelityFX Super Resolution 3", "m_FSR3QualityMode", "Quality"),
            ("amd.fsr2", "FidelityFX Super Resolution 2", "m_FSR2QualityMode", "Quality"),
            ("amd.fsr1", "FidelityFX Super Resolution 1.0", null, null),
        };

        public static void Configure(UniversalRenderPipelineAsset pipeline)
        {
            if (!pipeline) throw new ArgumentNullException(nameof(pipeline));
            if (!AssetDatabase.Contains(pipeline))
                throw new InvalidOperationException("Create the URP asset before configuring upscaler subassets.");

            // ScalingMode and the priority list only have internal setters in URP 17.7.
            // With no supported entry URP defaults to automatic filtering. Keeping the
            // base scale at one makes that fallback native. UpscaleStatus scopes the
            // lower spatial scale to cameras that actually select FSR 1.
            pipeline.msaaSampleCount = 1;
            pipeline.renderScale = 1f;
            using var asset = new SerializedObject(pipeline);
            var scaling = Field(asset, "m_ScalingMode");
            scaling.enumValueIndex = EnumIndex(scaling, "Upscaling");
            var priority = Field(asset, "m_UpscalerPriority");
            priority.arraySize = Order.Length;
            for (int i = 0; i < Order.Length; ++i)
            {
                var entry = priority.GetArrayElementAtIndex(i);
                entry.FindPropertyRelative("upscalerId").stringValue = Order[i].id;
                entry.FindPropertyRelative("upscalerName").stringValue = Order[i].label;
            }
            // This is the same subasset management routine used by the URP Inspector.
            // Missing platform types get their Quality defaults in Core's Upscaling constructor.
            UpscalerOptions.ValidateSerializedUpscalerOptionReferencesWithinRPAsset(
                pipeline, Field(asset, "m_UpscalerOptions"), Array.ConvertAll(Order, item => item.id));
            asset.ApplyModifiedPropertiesWithoutUndo();

            foreach (var item in Order)
            {
                if (item.qualityField == null) continue;
                var options = pipeline.GetUpscalerOptions(item.id);
                if (!options) continue;
                options.resolutionMode = UpscalerResolutionMode.QualityMode;
                using var serialized = new SerializedObject(options);
                var quality = Field(serialized, item.qualityField);
                quality.enumValueIndex = EnumIndex(quality, item.preset);
                serialized.ApplyModifiedPropertiesWithoutUndo();
                EditorUtility.SetDirty(options);
            }
            EditorUtility.SetDirty(pipeline);
            Verify(pipeline);
        }

        public static void Verify(UniversalRenderPipelineAsset pipeline)
        {
            using var asset = new SerializedObject(pipeline);
            var scaling = Field(asset, "m_ScalingMode");
            var priority = Field(asset, "m_UpscalerPriority");
            if (scaling.enumValueIndex != EnumIndex(scaling, "Upscaling") || priority.arraySize != Order.Length ||
                pipeline.msaaSampleCount != 1 || pipeline.renderScale != 1f)
                throw new InvalidOperationException("Expected URP upscaling, MSAA off and native fallback.");

            for (int i = 0; i < Order.Length; ++i)
            {
                var item = Order[i];
                var entry = priority.GetArrayElementAtIndex(i);
                if (entry.FindPropertyRelative("upscalerId").stringValue != item.id ||
                    entry.FindPropertyRelative("upscalerName").stringValue != item.label)
                    throw new InvalidOperationException($"Missing {item.id} at URP priority {i}.");
                if (item.qualityField == null || !UpscalerRegistry.s_RegisteredUpscalers.ContainsKey(item.id)) continue;
                var options = pipeline.GetUpscalerOptions(item.id);
                if (!options || options.resolutionMode != UpscalerResolutionMode.QualityMode)
                    throw new InvalidOperationException($"Missing {item.id} Quality Mode options.");
                using var serialized = new SerializedObject(options);
                var quality = Field(serialized, item.qualityField);
                if (quality.enumValueIndex != EnumIndex(quality, item.preset))
                    throw new InvalidOperationException($"Expected {item.id} {item.preset}.");
            }
        }

        static SerializedProperty Field(SerializedObject owner, string name) =>
            owner.FindProperty(name) ?? throw new InvalidOperationException($"URP 17.7 field {name} missing.");

        static int EnumIndex(SerializedProperty field, string value)
        {
            int i = Array.IndexOf(field.enumNames, value);
            return i >= 0 ? i : throw new InvalidOperationException($"URP 17.7 {field.name} has no {value}.");
        }
    }
}

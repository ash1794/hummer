// Both the working/staged preflight and the history audit guard these paths.
// Keep this rule independent of the repository being inspected.
export const privatePath=/(?:^|\/)(?:\.env|\.netrc|\.npmrc|\.ssh|\.aws|\.vercel|\.codex[^/]*|\.git|id_(?:rsa|ed25519)|credentials?|cookies?|secrets?|private|personal|reference|raw|captures|checks|dist|node_modules|audio-source|art-source)(?:[./]|$)|^ops\/(?:astra-auth|README-astra)\.|\.(?:pem|key|p12|pfx|jks|har|log)$/i

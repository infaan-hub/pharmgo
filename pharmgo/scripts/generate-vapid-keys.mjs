// Generate a VAPID keypair for Web Push and print the .env values.
// Usage: node scripts/generate-vapid-keys.mjs
import webPush from "web-push";

const keys = webPush.generateVAPIDKeys();
console.log("VAPID_PUBLIC_KEY=" + JSON.stringify(keys.publicKey));
console.log("VAPID_PRIVATE_KEY=" + JSON.stringify(keys.privateKey));
console.log('VAPID_SUBJECT="https://your-production-domain.example"');

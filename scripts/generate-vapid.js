#!/usr/bin/env node
import webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();
console.log('Añade esto a tu .env:\n');
console.log(`GARA_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`GARA_VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('GARA_VAPID_SUBJECT=mailto:tu@email.com');

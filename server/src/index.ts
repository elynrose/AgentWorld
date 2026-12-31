import { createServer } from 'node:http';
import { config } from './config';
import { createApp } from './http/app';
import { attachRealtime } from './realtime';
import { joinFloor, leaveFloor } from './world/runtime';

const server = createServer(createApp());
attachRealtime(server, joinFloor, leaveFloor);
server.listen(config.PORT, () => console.log(`AgentWorld API on :${config.PORT}${config.FIRESTORE_EMULATOR_HOST ? ' (Firebase emulators)' : ''}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));

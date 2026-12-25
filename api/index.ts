import { createApp } from '../server/app.js';
import { createPollCapture } from '../server/httpTransport.js';

const app = createApp(createPollCapture().io);

export default app;

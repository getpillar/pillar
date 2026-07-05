import { request } from '@playwright/test';

async function globalSetup() {
  console.log('Waiting for backend API (http://127.0.0.1:4000/health)...');
  const reqContext = await request.newContext();
  let ready = false;
  const start = Date.now();
  
  while (!ready && Date.now() - start < 120000) {
    try {
      const res = await reqContext.get('http://127.0.0.1:4000/health');
      if (res.ok()) {
        ready = true;
      }
    } catch (e) {
      // ignore
    }
    if (!ready) {
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  
  if (!ready) {
    throw new Error("Backend API not ready after 120 seconds!");
  }
  console.log('Backend API is ready!');
}

export default globalSetup;

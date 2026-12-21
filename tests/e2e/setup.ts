import { resetDatabase, startInstance, suite } from '../helpers.ts';

export default async function setup() {
  suite.id = 3;
  await resetDatabase();
  const app = await startInstance(3121, { SIMULATE: 'on' });
  return () => app.stop();
}

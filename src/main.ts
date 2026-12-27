import { writeFile } from 'node:fs/promises';
import { Actor, log } from 'apify';
import { errorMessage } from './http.js';
import { normalizeInput } from './input.js';
import { fetchEpic } from './stores/epic.js';
import { fetchGog } from './stores/gog.js';
import { fetchSteam } from './stores/steam.js';
import type { ActorInput, GameResult, NormalizedInput, Store } from './types.js';

async function collectFromStore(store: Store, input: NormalizedInput): Promise<GameResult[]> {
  try {
    switch (store) {
      case 'epic':
        return await fetchEpic(input.includeUpcoming);
      case 'steam':
        return await fetchSteam();
      case 'gog':
        return await fetchGog(input.maxResults);
    }
  } catch (error) {
    log.warning(`Store "${store}" failed; continuing with other stores: ${errorMessage(error)}`);
    return [];
  }
}

function isAtApifyPlatform(): boolean {
  const value = process.env.APIFY_IS_AT_HOME;
  return value === '1' || value === 'true';
}

async function pushAndCharge(results: GameResult[]): Promise<GameResult[]> {
  if (results.length === 0) return [];

  if (!isAtApifyPlatform()) {
    await Actor.pushData(results);
    log.info(`Local run: pushing ${results.length} result(s) without pay-per-event charging.`);
    return results;
  }

  try {
    const chargeResult = await Actor.charge({ eventName: 'game-result', count: results.length });
    const chargedResults = results.slice(0, chargeResult.chargedCount);
    if (chargedResults.length < results.length) {
      log.warning(
        `Charge limit reached: charged ${chargeResult.chargedCount} of ${results.length} result(s); skipping the rest.`,
      );
    }
    if (chargedResults.length > 0) {
      await Actor.pushData(chargedResults);
    }
    return chargedResults;
  } catch (error) {
    log.warning(`Actor.charge failed; pushing ${results.length} result(s) without charging: ${errorMessage(error)}`);
    await Actor.pushData(results);
    return results;
  }
}

async function writeLocalOutput(results: GameResult[]): Promise<void> {
  const wantsStdout = process.argv.includes('--local') || process.env.PRINT_RESULTS === '1';
  const outputFile = process.env.LOCAL_OUTPUT_FILE;

  if (!wantsStdout && !outputFile) return;

  const serialized = `${JSON.stringify(results, null, 2)}\n`;
  if (wantsStdout) process.stdout.write(serialized);
  if (outputFile) await writeFile(outputFile, serialized, 'utf8');
}

await Actor.init();
let exitCode = 0;

try {
  let rawInput: ActorInput | null = null;
  try {
    rawInput = await Actor.getInput<ActorInput>();
  } catch (error) {
    if (!(error instanceof Error && /Input does not exist/i.test(error.message))) throw error;
    log.info('No INPUT record found; using default input.');
  }
  const input = normalizeInput(rawInput);
  log.info(
    `Querying stores: ${input.stores.length > 0 ? input.stores.join(', ') : '(none)'} (includeUpcoming=${input.includeUpcoming}, maxResults=${input.maxResults}).`,
  );

  const resultsByStore = await Promise.all(
    input.stores.map((store) => collectFromStore(store, input)),
  );

  input.stores.forEach((store, index) => {
    log.info(`Store "${store}": ${resultsByStore[index].length} matching game(s).`);
  });

  const collected = resultsByStore.flat();
  const limitedResults = collected.slice(0, input.maxResults);
  log.info(
    `Found ${collected.length} matching game(s) across selected stores; processing ${limitedResults.length} (maxResults=${input.maxResults}).`,
  );

  const pushedResults = await pushAndCharge(limitedResults);
  await writeLocalOutput(pushedResults);
} catch (error) {
  exitCode = 1;
  log.error(`Actor run failed: ${errorMessage(error)}`);
} finally {
  await Actor.exit({ exitCode });
}

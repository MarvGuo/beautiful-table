const DEBUG_LOG_PREFIX = "[Beautiful Table Debug]";

export type BeautifulTableDebugPayload = Record<string, unknown>;

export class BeautifulTableDebugLogger {
	constructor(private readonly isEnabled: () => boolean) {}

	get enabled(): boolean {
		return this.isEnabled();
	}

	log(event: string, payload: BeautifulTableDebugPayload = {}): void {
		if (!this.enabled) {
			return;
		}

		const entry = {
			event,
			time: new Date().toISOString(),
			...payload,
		};

		try {
			console.debug(`${DEBUG_LOG_PREFIX} ${JSON.stringify(entry)}`);
		} catch {
			console.debug(DEBUG_LOG_PREFIX, event, entry);
		}
	}
}

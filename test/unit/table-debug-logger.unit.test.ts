import {afterEach, describe, expect, it, vi} from "vitest";
import {BeautifulTableDebugLogger} from "../../src/core/table-debug-logger";

describe("table debug logger", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("does not log while disabled", () => {
		const consoleDebug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
		const logger = new BeautifulTableDebugLogger(() => false);

		logger.log("test:event", {value: 1});

		expect(consoleDebug).not.toHaveBeenCalled();
	});

	it("prints one-line JSON diagnostics while enabled", () => {
		const consoleDebug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
		const logger = new BeautifulTableDebugLogger(() => true);

		logger.log("test:event", {value: 1});

		expect(consoleDebug).toHaveBeenCalledTimes(1);
		expect(consoleDebug.mock.calls[0]?.[0]).toContain("[Beautiful Table Debug]");
		expect(consoleDebug.mock.calls[0]?.[0]).toContain("\"event\":\"test:event\"");
		expect(consoleDebug.mock.calls[0]?.[0]).toContain("\"value\":1");
	});
});

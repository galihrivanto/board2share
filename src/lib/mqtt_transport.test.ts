import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MQTTTransport } from "./mqtt_transport";

class FakeMqttClient extends EventEmitter {
	subscribe = vi.fn((_topic: string, cb?: (err: Error | null) => void) => {
		cb?.(null);
	});
	publish = vi.fn();
	end = vi.fn();
}

const fakeClient = new FakeMqttClient();

vi.mock("mqtt", () => ({
	default: {
		connect: vi.fn(() => fakeClient),
	},
}));

describe("MQTTTransport", () => {
	beforeEach(() => {
		fakeClient.removeAllListeners();
		fakeClient.subscribe.mockClear();
		fakeClient.publish.mockClear();
		fakeClient.end.mockClear();
	});

	it("connects, subscribes to topic, and forwards parsed JSON messages", () => {
		const transport = new MQTTTransport<{ hello: string }>(
			"wss://example.test:8081",
			"room-123",
		);
		const onConnected = vi.fn();
		const onReceive = vi.fn();
		transport.OnConnected = onConnected;
		transport.OnReceive = onReceive;

		transport.Connect();
		fakeClient.emit("connect");

		expect(onConnected).toHaveBeenCalledTimes(1);
		expect(fakeClient.subscribe).toHaveBeenCalledWith(
			"room-123",
			expect.any(Function),
		);

		fakeClient.emit(
			"message",
			"room-123",
			Buffer.from(JSON.stringify({ hello: "world" })),
		);
		expect(onReceive).toHaveBeenCalledWith({ hello: "world" });
	});

	it("reports malformed JSON payloads to OnError without throwing", () => {
		const transport = new MQTTTransport<{ hello: string }>(
			"wss://example.test:8081",
			"room-123",
		);
		const onReceive = vi.fn();
		const onError = vi.fn();
		transport.OnReceive = onReceive;
		transport.OnError = onError;

		transport.Connect();
		fakeClient.emit("message", "room-123", Buffer.from("{invalid json"));

		expect(onReceive).not.toHaveBeenCalled();
		expect(onError).toHaveBeenCalledWith(expect.any(Error));
	});

	it("publishes serialized data and cleans up on Disconnect", () => {
		const transport = new MQTTTransport<{ x: number }>(
			"wss://example.test:8081",
			"room-123",
		);
		const onDisconnected = vi.fn();
		transport.OnDisconnected = onDisconnected;

		transport.Connect();
		transport.Send({ x: 42 });
		expect(fakeClient.publish).toHaveBeenCalledWith(
			"room-123",
			JSON.stringify({ x: 42 }),
		);

		fakeClient.emit("close");
		expect(onDisconnected).toHaveBeenCalledTimes(1);

		transport.Disconnect();
		expect(fakeClient.end).toHaveBeenCalledTimes(1);
	});
});

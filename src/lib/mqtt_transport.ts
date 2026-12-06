import mqtt, { type MqttClient } from "mqtt";
import type { ITransport } from "./types";

export class MQTTTransport<T> implements ITransport<T> {
	private _url = "";
	private _topic = "";
	private _client: MqttClient | null = null;

	OnReceive?: (data: T) => void;
	OnError?: (err: Error) => void;
	OnConnected?: () => void;
	OnDisconnected?: () => void;

	constructor(url: string, topic: string) {
		this._url = url;
		this._topic = topic;
	}

	Connect(): void {
		const options = {
			keepalive: 30,
		};

		this._client = mqtt.connect(this._url, options);
		this._client.on("connect", () => {
			this.OnConnected?.();

			this._client?.subscribe(this._topic, (err) => {
				if (err) {
					this.OnError?.(err);
				}
			});
		});

		this._client.on("message", (_, message) => {
			if (!this.OnReceive) return;

			try {
				const parsed = JSON.parse(message.toString()) as T;
				this.OnReceive(parsed);
			} catch (err) {
				this.OnError?.(
					err instanceof Error
						? err
						: new Error("Failed to parse MQTT message"),
				);
			}
		});

		this._client.on("error", (err) => {
			this.OnError?.(err);
		});

		this._client.on("close", () => {
			this.OnDisconnected?.();
		});
	}

	Disconnect(): void {
		this._client?.end();
		this._client = null;
	}

	Send(data: T): void {
		if (this._client) {
			this._client.publish(this._topic, JSON.stringify(data));
		}
	}
}

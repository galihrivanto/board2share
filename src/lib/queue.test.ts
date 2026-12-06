import { describe, expect, it } from "vitest";
import Queue from "./queue";

describe("Queue", () => {
	it("enqueues and dequeues items in FIFO order", () => {
		const queue = new Queue<number>();
		expect(queue.isEmpty()).toBe(true);
		expect(queue.size).toBe(0);
		expect(queue.dequeue()).toBeUndefined();

		queue.enqueue(1);
		queue.enqueue(2);
		queue.enqueue(3);

		expect(queue.isEmpty()).toBe(false);
		expect(queue.size).toBe(3);
		expect(queue.dequeue()).toBe(1);
		expect(queue.dequeue()).toBe(2);
		expect(queue.size).toBe(1);
		expect(queue.dequeue()).toBe(3);
		expect(queue.isEmpty()).toBe(true);
		expect(queue.dequeue()).toBeUndefined();
	});

	it("handles large volumes with internal compaction", () => {
		const queue = new Queue<number>();
		const total = 3000;

		for (let i = 0; i < total; i++) {
			queue.enqueue(i);
		}
		expect(queue.size).toBe(total);

		for (let i = 0; i < total; i++) {
			expect(queue.dequeue()).toBe(i);
		}
		expect(queue.isEmpty()).toBe(true);
		expect(queue.size).toBe(0);
	});
});

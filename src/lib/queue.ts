export default class Queue<T> {
	private items: (T | undefined)[] = [];
	private head = 0;

	enqueue(item: T): void {
		this.items.push(item);
	}

	dequeue(): T | undefined {
		if (this.head >= this.items.length) {
			return undefined;
		}

		const item = this.items[this.head];
		this.items[this.head] = undefined;
		this.head++;

		if (this.head > 1024 && this.head * 2 >= this.items.length) {
			this.items = this.items.slice(this.head);
			this.head = 0;
		}

		return item;
	}

	get size(): number {
		return this.items.length - this.head;
	}

	isEmpty(): boolean {
		return this.head >= this.items.length;
	}
}

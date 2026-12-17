export class HttpClient {
	public async getJson<TResponse>(url: string, signal?: AbortSignal): Promise<TResponse> {
		return this.readJson(await (signal ? fetch(url, { signal }) : fetch(url)));
	}

	public async postJson<TResponse>(url: string, value?: unknown): Promise<TResponse> {
		const response = await fetch(url, {
			method: "POST",
			headers: { "X-Notes-App": "1", "Content-Type": "application/json" },
			body: JSON.stringify(value),
		});
		return this.readJson(response);
	}

	public async postForm<T>(url: string, body: FormData): Promise<T> {
		return this.readJson(await fetch(url, { method: "POST", headers: { "X-Notes-App": "1" }, body }));
	}

	private async readJson<TResponse>(response: Response): Promise<TResponse> {
		if (!response.ok) {
			const error = await response.json().catch(() => null);
			throw new Error(error?.message ?? `Request failed: ${response.status} ${response.statusText}`);
		}

		return response.json();
	}
}

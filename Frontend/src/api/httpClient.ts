export class HttpClient {
	public async getJson<TResponse>(url: string): Promise<TResponse> {
		return this.readJson(await fetch(url));
	}

	public async postJson<TResponse>(url: string, value?: unknown): Promise<TResponse> {
		const response = await fetch(url, {
			method: "POST",
			headers: { "X-Notes-App": "1", "Content-Type": "application/json" },
			body: JSON.stringify(value),
		});
		return this.readJson(response);
	}

	private async readJson<TResponse>(response: Response): Promise<TResponse> {
		if (!response.ok) {
			const error = await response.json().catch(() => null);
			throw new Error(error?.message ?? `Request failed: ${response.status} ${response.statusText}`);
		}

		return response.json();
	}
}

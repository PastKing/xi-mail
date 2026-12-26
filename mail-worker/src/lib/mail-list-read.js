import { d1Diagnostic } from './d1-diagnostic';

// Retry only the failed SELECT. Never replay mailbox sync, writes or the entire request.
export async function readMailList(query, method = 'all') {
	const read = () => method === 'get' ? query.get() : query.all();
	try {
		return await read();
	} catch (error) {
		if (d1Diagnostic(error)?.message !== 'D1 busy') throw error;
		await new Promise(resolve => setTimeout(resolve, 100 + Math.floor(Math.random() * 150)));
		return read();
	}
}

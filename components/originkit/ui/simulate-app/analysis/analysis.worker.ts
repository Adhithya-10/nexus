// Advanced-analysis worker: receives one AnalysisRequest, posts progress and one done/error message.
// Cancellation terminates the worker (a running solve cannot read messages), exactly as the transient worker does.
import { handleAnalysisRequest, type AnalysisMessage, type AnalysisRequest } from "@/lib/nexus/analysis/run";

const scope = self as unknown as { onmessage: ((e: MessageEvent<AnalysisRequest>) => void) | null; postMessage: (m: AnalysisMessage) => void };

scope.onmessage = (e) => {
  handleAnalysisRequest(e.data, (m) => scope.postMessage(m));
};

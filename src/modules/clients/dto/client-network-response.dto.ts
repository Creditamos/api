import { maskDocument } from './client-response.dto';

export interface ClientNetworkResponse {
  client_id: string;
  client_name: string;
  client_code: string;
  document_number: string;
  class_name: string | null;
  subclass_name: string | null;
  headquarters_name: string | null;
  master_agent_name: string | null;
}

export function toNetworkResponseList(
  rows: {
    client_id: string;
    client_name: string;
    client_code: string;
    document_number: string;
    class_name: string | null;
    subclass_name: string | null;
    headquarters_name: string | null;
    master_agent_name: string | null;
  }[],
): ClientNetworkResponse[] {
  return rows.map((r) => ({
    ...r,
    document_number: maskDocument(r.document_number),
  }));
}

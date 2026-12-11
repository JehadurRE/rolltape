import { COMMENT_MARKER } from "./comment.js";

export interface IssueComment {
  id: number;
  body?: string | null;
}

export interface CommentClient {
  listComments(): Promise<IssueComment[]>;
  createComment(body: string): Promise<void>;
  updateComment(id: number, body: string): Promise<void>;
}

export async function upsertMarkedComment(
  client: CommentClient,
  body: string,
  marker = COMMENT_MARKER,
): Promise<"created" | "updated"> {
  const existing = (await client.listComments()).find((comment) => comment.body?.includes(marker));
  if (existing) {
    await client.updateComment(existing.id, body);
    return "updated";
  }
  await client.createComment(body);
  return "created";
}

interface CommentPage {
  id: number;
  body?: string | null;
}

export interface IssuesApi {
  listComments(params: {
    owner: string;
    repo: string;
    issue_number: number;
    per_page?: number;
    page?: number;
  }): Promise<{ data: CommentPage[] }>;
  createComment(params: { owner: string; repo: string; issue_number: number; body: string }): Promise<unknown>;
  updateComment(params: { owner: string; repo: string; comment_id: number; body: string }): Promise<unknown>;
}

export function commentClientFromIssues(issues: IssuesApi, owner: string, repo: string, issueNumber: number): CommentClient {
  return {
    async listComments() {
      const comments: IssueComment[] = [];
      for (let page = 1; page <= 20; page++) {
        const { data } = await issues.listComments({ owner, repo, issue_number: issueNumber, per_page: 100, page });
        comments.push(...data);
        if (data.length < 100) break;
      }
      return comments;
    },
    async createComment(body) {
      await issues.createComment({ owner, repo, issue_number: issueNumber, body });
    },
    async updateComment(id, body) {
      await issues.updateComment({ owner, repo, comment_id: id, body });
    },
  };
}

export function pullRequestNumber(
  eventName: string | undefined,
  payload: { pull_request?: { number?: number }; number?: number },
): number | undefined {
  if (eventName !== "pull_request" && eventName !== "pull_request_target") return undefined;
  return payload.pull_request?.number ?? payload.number;
}

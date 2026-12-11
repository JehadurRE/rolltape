import { describe, expect, it } from "vitest";
import { COMMENT_MARKER } from "./comment.js";
import { commentClientFromIssues, pullRequestNumber, upsertMarkedComment, type CommentClient, type IssuesApi } from "./github.js";

describe("pull request comment updates", () => {
  it("updates the comment that already contains the marker", async () => {
    const updated: Array<{ id: number; body: string }> = [];
    const created: string[] = [];
    const client: CommentClient = {
      async listComments() {
        return [
          { id: 1, body: "unrelated" },
          { id: 7, body: `${COMMENT_MARKER}\nold` },
        ];
      },
      async createComment(body) {
        created.push(body);
      },
      async updateComment(id, body) {
        updated.push({ id, body });
      },
    };
    expect(await upsertMarkedComment(client, `${COMMENT_MARKER}\nnext`)).toBe("updated");
    expect(updated).toEqual([{ id: 7, body: `${COMMENT_MARKER}\nnext` }]);
    expect(created).toEqual([]);
  });

  it("creates a comment when the marker is absent and finds one on a later page", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ id: index + 1, body: "nope" }));
    const updated: number[] = [];
    const issues: IssuesApi = {
      async listComments(params) {
        if (params.page === 2) return { data: [{ id: 250, body: `${COMMENT_MARKER}\nold` }] };
        return { data: firstPage };
      },
      async createComment() {
        throw new Error("should update");
      },
      async updateComment(params) {
        updated.push(params.comment_id);
      },
    };
    const client = commentClientFromIssues(issues, "JehadurRE", "rolltape", 4);
    expect(await upsertMarkedComment(client, `${COMMENT_MARKER}\nnext`)).toBe("updated");
    expect(updated).toEqual([250]);

    const created: string[] = [];
    const empty: IssuesApi = {
      async listComments() {
        return { data: [] };
      },
      async createComment(params) {
        created.push(params.body);
      },
      async updateComment() {
        throw new Error("should create");
      },
    };
    expect(await upsertMarkedComment(commentClientFromIssues(empty, "JehadurRE", "rolltape", 4), `${COMMENT_MARKER}\nfirst`)).toBe(
      "created",
    );
    expect(created).toEqual([`${COMMENT_MARKER}\nfirst`]);
  });

  it("reads the pull request number only for pull_request events", () => {
    expect(pullRequestNumber("pull_request", { pull_request: { number: 12 } })).toBe(12);
    expect(pullRequestNumber("pull_request_target", { number: 3 })).toBe(3);
    expect(pullRequestNumber("push", { number: 3 })).toBeUndefined();
  });
});

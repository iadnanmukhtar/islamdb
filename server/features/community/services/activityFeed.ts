import type { RowDataPacket } from "mysql2";

export type ActivityId = number | string;
export type FeedParameters = (ActivityId | ActivityId[])[];
export type CommunityQuery = <Row extends RowDataPacket = RowDataPacket>(statement: string, values?: (ActivityId | ActivityId[] | null | Buffer | boolean)[]) => Promise<Row[]>;
import type {AccountProfile} from "../../account/services/LocalAuth.js";
export type Member = Pick<AccountProfile, "uid"> & Partial<AccountProfile>;
export interface FeedScope {
  scope: string;
  user?: Member | null;
  author?: { uid: string } | null;
  limit: number;
  selection?: Record<string, ActivityId[]>;
  hiddenOnly?: boolean;
}
export interface VoteTarget {
  id?: ActivityId; activity?: string; likeSource?: string; likeId?: ActivityId; status?: string;
  likeCount?: number; liked?: boolean; dislikeCount?: number; disliked?: boolean;
  repostCount?: number; reposted?: boolean; commentCount?: number;
}
export const reflectionTables = ['hadiths_comments', 'blog_comments'];
export function scopeWhere(scope: string, user: FeedScope['user'], author: FeedScope['author'], field: string, params: FeedParameters) {
  let where = '';
  if (scope === 'mine' || scope === 'following') {
    if (!user) throw new Error('A member is required for a personal feed.');
    params.push(user.uid);
    where += scope === 'mine' ? ` AND ${field}=?` : ` AND EXISTS (SELECT 1 FROM community_follows f WHERE f.author_uid=${field} AND f.follower_uid=?)`;
  }
  if (author) { where += ` AND ${field}=?`; params.push(author.uid); }
  return where;
}

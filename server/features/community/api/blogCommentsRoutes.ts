import Utils from "../../reader/services/Utils.js";
import createReflectionRouter from "./reflectionsRoutes.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

export default createReflectionRouter({
  debugName: 'hadithdb:blog-comments',
  table: 'blog_comments',
  votesTable: 'blog_comments_votes',
  targetParam: 'slug',
  targetColumn: 'post_slug',
  replyAnchor: '#blog-comments',
  invalidTargetError: 'Invalid blog post id',
  parseTarget(value) {
    const slug = Utils.trimToEmpty(String(value ?? ""));
    return slug ? { value: slug, sql: `'${Utils.escSQL(slug)}'` } : null;
  },
  responseFields(row) {
    return { slug: row.post_slug };
  },
  notificationFields(row) {
    return { slug: row.post_slug };
  },
  describe(payload) {
    return {
      subject: `blog post ${payload.slug}`,
      url: `${runtime.settings.blog.url}/${payload.slug}`
    };
  }
});

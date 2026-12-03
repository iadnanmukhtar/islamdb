import { hasDatabaseCode, type SchemaQuery } from "../../../dbErrors.js";
import httpErrors from "http-errors";
import blogCover from "./BlogCover.js";

async function migrate(sql: SchemaQuery) {
 for(const [table,column] of [['community_posts','cover_url'],['community_posts','public_cover_url'],['community_revisions','cover_url']]){
  try{await sql(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT NULL`);}catch(e){if(!hasDatabaseCode(e, 'ER_DUP_FIELDNAME'))throw e;}
 }
 await sql(`UPDATE community_posts p JOIN community_blog_imports b ON b.post_id=p.id SET
 p.cover_url=COALESCE(p.cover_url,NULLIF(JSON_UNQUOTE(JSON_EXTRACT(b.attributes_json,'$.cover')),'null'),''),
 p.public_cover_url=COALESCE(p.public_cover_url,NULLIF(JSON_UNQUOTE(JSON_EXTRACT(b.attributes_json,'$.cover')),'null'),'')
 WHERE p.cover_url IS NULL OR p.public_cover_url IS NULL`);
 for(const column of ['cover_url','public_cover_url']){
  try{await sql(`ALTER TABLE community_posts ADD INDEX idx_community_posts_${column} (${column}(64))`);}
  catch(e){if(!hasDatabaseCode(e, 'ER_DUP_KEYNAME'))throw e;}
 }
 await sql("UPDATE community_posts SET cover_url=COALESCE(cover_url,''),public_cover_url=COALESCE(public_cover_url,'') WHERE cover_url IS NULL OR public_cover_url IS NULL");
}
function url(value?: string | null){return value && !/^(https?:\/\/|\/)/i.test(value)?'/blog/'+value:value||'';}
async function validate(q: (sql: string, values: string[]) => Promise<unknown[]>, user: { uid: string }, value: unknown, previous?: string){
 if(value===undefined)return previous||'';
 if(typeof value!=='string')throw httpErrors(400,'Choose a cover image.');
 if(value===blogCover)return '';
 if(value==='' || value===url(previous))return value;
 // Older editor tabs may contain the URL encoded by the imported blog card.
 if(previous && value===encodeURI(url(previous)).replace(/%25([0-9a-f]{2})/gi,'%$1'))return url(previous);
 const match=value.match(/^\/community\/media\/([a-f0-9]{32})$/);
 if(!match || !(await q('SELECT id FROM community_media WHERE id=? AND user_uid=?',[match[1],user.uid])).length)throw httpErrors(400,'Choose an image uploaded to your account.');
 return value;
}
export default {migrate,url,validate};

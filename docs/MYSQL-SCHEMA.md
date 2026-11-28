# MySQL schema inventory

Read-only snapshot of the schema configured by the sibling HadithDB checkout. Source: MySQL information_schema, 2026-11-27. Only schema metadata was selected. Column order follows the database. Index column lists preserve key order.

## attributions

BASE TABLE

`id int`, `attribution_en varchar(45)`, `attribution varchar(45)`

- `PRIMARY (id)`
- `undx_attribution (id)`

## blog_comments

BASE TABLE

`id int`, `post_slug varchar(255)`, `parentId int`, `createdAt datetime`, `user_uid varchar(255)`, `user_provider varchar(255)`, `user_name varchar(255)`, `user_email varchar(255)`, `user_photo varchar(1024)`, `text longtext`, `up_vote int`, `down_vote int`, `deleted tinyint`

- `PRIMARY (id)`

## blog_comments_votes

BASE TABLE

`id int`, `commentId int`, `user_uid varchar(255)`, `direction enum('up','down')`

- `PRIMARY (id)`

## books

BASE TABLE

`id int`, `hdith_book_id int`, `ordinal int`, `alias varchar(80)`, `hidden tinyint`, `virtual tinyint`, `type varchar(15)`, `source varchar(255)`, `lang varchar(12)`, `surah_dir tinyint`, `size enum('sm','md','lg')`, `shortName_en varchar(120)`, `shortName varchar(120)`, `name_en mediumtext`, `name mediumtext`, `title_en mediumtext`, `title mediumtext`, `author mediumtext`, `author_en mediumtext`, `death int`, `published_year int`, `publisher varchar(255)`, `description mediumtext`, `aqidah varchar(120)`, `format varchar(20)`, `properties json`, `created datetime`, `lastmod datetime`, `content_lastmod datetime`, `authorShortName varchar(255)`, `authorShortName_en varchar(255)`

- `book_alias_idx (alias)`
- `books_hdith_book_id (hdith_book_id)`
- `PRIMARY (id)`

## community_activity

BASE TABLE

`id bigint unsigned`, `source varchar(32)`, `source_id bigint unsigned`, `actor_uid varchar(128)`, `kind varchar(12)`, `activity_at datetime(3)`

- `activity_actor_kind_time (actor_uid,kind,activity_at,id)`
- `activity_actor_time (actor_uid,activity_at,id)`
- `activity_kind_time (kind,activity_at,id)`
- `activity_source (source,source_id)`
- `activity_time (activity_at,id)`
- `PRIMARY (id)`

## community_activity_state

BASE TABLE

`id tinyint`, `version int`

- `PRIMARY (id)`

## community_alert_reads

BASE TABLE

`user_uid varchar(128)`, `seen_at datetime(3)`

- `PRIMARY (user_uid)`

## community_author_aliases

BASE TABLE

`handle varchar(40)`, `author_uid varchar(128)`

- `PRIMARY (handle)`

## community_authors

BASE TABLE

`uid varchar(128)`, `handle varchar(40)`, `name varchar(120)`, `bio varchar(1000)`, `email varchar(320)`, `trusted tinyint`, `created_at datetime(3)`, `custom_name tinyint`, `profile_visibility varchar(7)`

- `handle (handle)`
- `PRIMARY (uid)`

## community_blog_imports

BASE TABLE

`post_id bigint unsigned`, `slug varchar(512)`, `attributes_json mediumtext`, `source_sha256 char(64)`, `source_markdown mediumtext`, `imported_at datetime(3)`

- `PRIMARY (post_id)`
- `slug (slug)`

## community_blog_media_imports

BASE TABLE

`user_uid varchar(128)`, `legacy_path varchar(512)`, `media_id char(32)`, `source_sha256 char(64)`

- `PRIMARY (user_uid,legacy_path)`

## community_blog_posts

BASE TABLE

`post_id bigint unsigned`, `marked_by varchar(128)`, `created_at datetime(3)`

- `PRIMARY (post_id)`

## community_comments

BASE TABLE

`id bigint unsigned`, `post_id bigint unsigned`, `parent_id bigint unsigned`, `author_uid varchar(128)`, `markdown text`, `deleted tinyint`, `created_at datetime(3)`

- `created_at (created_at)`
- `post_id (post_id,created_at)`
- `PRIMARY (id)`

## community_dislikes

BASE TABLE

`source varchar(32)`, `target_id bigint unsigned`, `user_uid varchar(128)`, `created_at datetime(3)`

- `PRIMARY (source,target_id,user_uid)`

## community_drive_files

BASE TABLE

`post_id bigint`, `user_uid varchar(128)`, `file_id varchar(128)`, `generation bigint`, `pending tinyint`, `available_at datetime(3)`, `synced_at datetime(3)`

- `pending_work (pending,available_at)`
- `PRIMARY (post_id)`

## community_drive_settings

BASE TABLE

`user_uid varchar(128)`, `enabled tinyint`

- `PRIMARY (user_uid)`

## community_email_outbox

BASE TABLE

`id bigint unsigned`, `post_id bigint unsigned`, `follower_uid varchar(128)`, `status varchar(16)`, `attempts int`, `available_at datetime(3)`, `locked_at datetime(3)`, `sent_at datetime(3)`

- `post_id (post_id,follower_uid)`
- `PRIMARY (id)`
- `status (status,available_at)`

## community_follows

BASE TABLE

`follower_uid varchar(128)`, `author_uid varchar(128)`, `email_enabled tinyint`, `unsubscribe_token char(64)`, `created_at datetime(3)`

- `author_uid (author_uid,email_enabled)`
- `PRIMARY (follower_uid,author_uid)`
- `unsubscribe_token (unsubscribe_token)`

## community_hadith_posts

BASE TABLE

`event_key char(64)`, `post_id bigint unsigned`, `created_at datetime(3)`

- `PRIMARY (event_key)`

## community_hidden_activity

BASE TABLE

`source varchar(32)`, `source_id bigint unsigned`

- `PRIMARY (source,source_id)`

## community_likes

BASE TABLE

`id bigint unsigned`, `source varchar(32)`, `target_id bigint unsigned`, `user_uid varchar(128)`, `created_at datetime(3)`

- `community_like_feed (created_at,id)`
- `community_like_user (source,target_id,user_uid)`
- `PRIMARY (id)`

## community_link_previews

BASE TABLE

`url_hash char(64)`, `url text`, `title varchar(300)`, `description varchar(600)`, `image text`, `updated_at datetime(3)`

- `PRIMARY (url_hash)`

## community_media

BASE TABLE

`id char(32)`, `user_uid varchar(128)`, `mime varchar(32)`, `bytes int unsigned`, `data mediumblob`, `created_at datetime(3)`

- `PRIMARY (id)`
- `user_uid (user_uid,created_at)`

## community_posts

BASE TABLE

`id bigint unsigned`, `author_uid varchar(128)`, `kind varchar(12)`, `title varchar(240)`, `markdown mediumtext`, `tags varchar(500)`, `status varchar(16)`, `version int`, `public_title varchar(240)`, `public_markdown mediumtext`, `public_tags varchar(500)`, `notify_email tinyint`, `published_at datetime(3)`, `updated_at datetime(3)`, `created_at datetime(3)`, `subtitle text`, `public_subtitle text`, `cover_url text`, `public_cover_url text`, `guid char(36)`, `category varchar(40)`, `public_category varchar(40)`, `related_article_id bigint unsigned`, `public_related_article_id bigint unsigned`, `public_updated_at datetime(3)`

- `community_posts_author (author_uid,updated_at)`
- `community_posts_guid (guid)`
- `community_posts_wall (status,published_at,id)`
- `community_related_article (public_related_article_id)`
- `PRIMARY (id)`

## community_profile_photos

BASE TABLE

`user_uid varchar(128)`, `hash char(64)`, `data mediumblob`

- `PRIMARY (user_uid)`

## community_reports

BASE TABLE

`id bigint unsigned`, `reporter_uid varchar(128)`, `post_id bigint unsigned`, `comment_id bigint unsigned`, `reason varchar(1000)`, `resolved tinyint`, `created_at datetime(3)`

- `PRIMARY (id)`
- `reporter_uid (reporter_uid,post_id,comment_id)`

## community_reposts

BASE TABLE

`id bigint unsigned`, `source varchar(32)`, `target_id bigint unsigned`, `user_uid varchar(128)`, `created_at datetime(3)`

- `created_at (created_at,id)`
- `PRIMARY (id)`
- `source (source,target_id,user_uid)`

## community_revisions

BASE TABLE

`id bigint unsigned`, `post_id bigint unsigned`, `version int`, `title varchar(240)`, `markdown mediumtext`, `tags varchar(500)`, `created_at datetime(3)`, `subtitle text`, `cover_url text`, `category varchar(40)`, `related_article_id bigint unsigned`

- `community_revision (post_id,version)`
- `PRIMARY (id)`

## content_item_bookmarks

BASE TABLE

`item_id bigint unsigned`, `user_uid varchar(128)`, `created_at datetime(3)`

- `PRIMARY (item_id,user_uid)`

## content_items

BASE TABLE

`id bigint unsigned`, `source_key varchar(191)`, `title text`, `url text`

- `PRIMARY (id)`
- `source_key (source_key)`

## email_preferences

BASE TABLE

`email_hash char(64)`, `unsubscribe_token char(64)`, `enabled tinyint`, `likes tinyint`, `reflections tinyint`, `replies tinyint`, `reactions tinyint`, `articles tinyint`, `updated_at timestamp`

- `PRIMARY (email_hash)`
- `unsubscribe_token (unsubscribe_token)`

## grader_dictionary_alias

BASE TABLE

`grader_id int`, `old_name varchar(255)`

- `PRIMARY (grader_id,old_name)`

## grader_dictionary_state

BASE TABLE

`id tinyint`, `revision bigint unsigned`

- `PRIMARY (id)`

## graders

BASE TABLE

`id int`, `shortName_en varchar(45)`, `shortName varchar(45)`, `name_en tinytext`, `name tinytext`

- `PRIMARY (id)`
- `undx_grader (id)`

## grades

BASE TABLE

`id int`, `grade_en varchar(45)`, `grade varchar(45)`

- `PRIMARY (id)`
- `undx_grade (id)`

## hadith_arabic_revision_state

BASE TABLE

`hadith_id int`, `arabic_hash char(64)`, `revised_at datetime`, `revised_by_user_uid varchar(128)`, `source varchar(64)`, `metadata_json json`, `createdAt datetime`, `updatedAt datetime`

- `ndx_hadith_arabic_revision_hash (arabic_hash)`
- `PRIMARY (hadith_id)`

## hadiths

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`
- Foreign key `attributionId → attributions.id`
- Foreign key `bookId → books.id`
- Foreign key `gradeId → grades.id`
- Foreign key `graderId → graders.id`

## hadiths_change_log

BASE TABLE

`change_id varchar(36)`, `change_name varchar(128)`, `table_name varchar(64)`, `row_id int`, `ref varchar(64)`, `old_chain mediumtext`, `old_body mediumtext`, `new_chain mediumtext`, `new_body mediumtext`, `applied_at datetime`, `applied_by varchar(128)`, `rolled_back_at datetime`, `rolled_back_by varchar(128)`

- `ndx_hadiths_change_log_applied (applied_at)`
- `ndx_hadiths_change_log_rollback (rolled_back_at)`
- `ndx_hadiths_change_log_row (table_name,row_id)`
- `PRIMARY (change_id,row_id)`

## hadiths_commentary

BASE TABLE

`id int`, `bookId int`, `hadithId int`, `surah smallint unsigned`, `ayahFrom smallint unsigned`, `ayahTo smallint unsigned`, `passageNum smallint unsigned`, `text mediumtext`, `text_en mediumtext`, `text_ur longtext`, `footnotes mediumtext`, `footnotes_en mediumtext`, `footnotes_ur longtext`, `created datetime`, `lastmod datetime`

- `hadiths_commentary_book_idx (bookId)`
- `hadiths_commentary_book_passage_idx (bookId,surah,ayahFrom,ayahTo)`
- `hadiths_commentary_hadith_idx (hadithId)`
- `PRIMARY (id)`
- Foreign key `hadithId → hadiths.id`
- Foreign key `bookId → books.id`

## hadiths_comments

BASE TABLE

`id int`, `hadithId int`, `type varchar(16)`, `ref_num varchar(45)`, `parentId int`, `createdAt datetime`, `user_uid varchar(255)`, `user_provider varchar(255)`, `user_name varchar(255)`, `user_email varchar(255)`, `user_photo varchar(1024)`, `text longtext`, `up_vote int`, `down_vote int`, `deleted tinyint`

- `hadiths_comments_hadith_deleted_created_idx (hadithId,deleted,createdAt)`
- `ndx_hadiths_comments_type_target (type,hadithId)`
- `PRIMARY (id)`

## hadiths_comments_votes

BASE TABLE

`id int`, `commentId int`, `user_uid varchar(255)`, `direction enum('up','down')`

- `PRIMARY (id)`

## hadiths_grades

BASE TABLE

`id int`, `hadithId int`, `graderId int`, `gradeId int`, `comment varchar(45)`

- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_hadithId (hadithId)`
- `ndx_unique (hadithId,graderId,gradeId)`
- `PRIMARY (id)`

## hadiths_likes

BASE TABLE

`id int`, `hadithId int`, `type varchar(16)`, `ref_num varchar(45)`, `user_uid varchar(255)`, `createdAt datetime`, `ip varchar(45)`, `user_provider varchar(255)`, `user_name varchar(255)`, `user_email varchar(255)`, `ua varchar(255)`

- `hadith_idx (hadithId)`
- `ndx_hadiths_likes_type_target_user (type,hadithId,user_uid)`
- `PRIMARY (id)`

## hadiths_narrs

BASE TABLE

`id int`, `hadithId int`, `chainNum tinyint`, `ordinal int`, `narrId int`, `name_en mediumtext`, `name mediumtext`

- `fk_narr_hadith_idx (hadithId)`
- `PRIMARY (id)`
- `undx_narr (hadithId,chainNum,ordinal)`
- Foreign key `hadithId → hadiths.id`

## hadiths_sharh

BASE TABLE

`hadithId int`, `source_key varchar(64)`, `source_name varchar(255)`, `query_text text`, `sharh_id varchar(64)`, `hadith longtext`, `rawi text`, `mohdith text`, `book text`, `number_or_page text`, `grade text`, `takhrij longtext`, `categories_json longtext`, `dorar_hadith_tag varchar(64)`, `osoul_url varchar(512)`, `sharh_hadith longtext`, `sharh_rawi text`, `sharh_mohdith text`, `sharh_book text`, `sharh_number_or_page text`, `sharh_grade text`, `sharh_takhrij longtext`, `sharh_format varchar(32)`, `sharh longtext`, `source_url varchar(512)`, `created_at datetime`, `updated_at datetime`

- `ndx_hadiths_sharh_sharh_id (sharh_id)`
- `PRIMARY (hadithId,source_key)`

## hadiths_sim

BASE TABLE

`id int`, `hadithId1 int`, `hadithId2 int`, `ref_num varchar(45)`, `similarity_source varchar(64)`, `similarity_imported tinyint(1)`, `similarity_ordinal smallint unsigned`, `matched_words_count smallint unsigned`, `coverage decimal(6,2) unsigned`, `similarity_score decimal(6,2) unsigned`, `match_words text`

- `ndx_hadiths_sim_source_order (similarity_source,hadithId1,similarity_ordinal)`
- `ndx_id1 (hadithId1)`
- `ndx_id2 (hadithId2)`
- `ndx_unique (hadithId1,hadithId2)`
- `PRIMARY (id)`
- Foreign key `hadithId1 → hadiths.id`

## hadiths_sim_candidates

BASE TABLE

`id int`, `hadithId1 int`, `hadithId2 int`, `ref_num varchar(45)`, `rating decimal(10,3)`

- `ndx_id1 (hadithId1)`
- `ndx_id2 (hadithId2)`
- `ndx_rating (rating)`
- `ndx_ref_num (ref_num)`
- `ndx_unique (hadithId1,hadithId2)`
- `PRIMARY (id)`
- Foreign key `hadithId1 → hadiths.id`

## hadiths_sim_suppressed

BASE TABLE

`hadithId1 int`, `hadithId2 int`, `created timestamp`

- `hadiths_sim_suppressed_hadithId2 (hadithId2)`
- `PRIMARY (hadithId1,hadithId2)`

## hadiths_tags

BASE TABLE

`id int`, `hadithId int`, `tagId int`

- `ndx_hadithId (hadithId)`
- `ndx_tag (tagId)`
- `ndx_unique (hadithId,tagId)`
- `PRIMARY (id)`
- Foreign key `hadithId → hadiths.id`
- Foreign key `tagId → tags.id`

## hadiths_virtual

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2)`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `num varchar(15)`, `num0 decimal(10,3)`, `hadithId int`, `ref_num varchar(45)`, `textActual longtext`, `bookActual varchar(45)`, `muttafaq tinyint(1)`, `note_en mediumtext`, `note mediumtext`, `lastmod datetime`, `lastfixed datetime`, `lastmod_user varchar(45)`

- `id_UNIQUE (id)`
- `ndx_book (bookId)`
- `ndx_chapter (bookId,h1,hadithId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_hadithId (hadithId)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_toc (tocId)`
- `ndx_virtual_h1_order (bookId,h1,ordinal)`
- `ndx_virtual_h2_order (bookId,h1,h2,ordinal)`
- `ndx_virtual_h3_order (bookId,h1,h2,h3,ordinal)`
- `PRIMARY (id)`
- Foreign key `bookId → books.id`
- Foreign key `hadithId → hadiths.id`
- Foreign key `tocId → toc.id`

## hdith_bilingual_pairs

BASE TABLE

`id bigint unsigned`, `pair_type varchar(32)`, `pair_key varchar(255)`, `value_ar varchar(255)`, `value_en varchar(255)`, `hidden tinyint(1)`, `updated_at timestamp`

- `hdith_bilingual_pair_key (pair_type,pair_key)`
- `PRIMARY (id)`

## hdith_book_mappings

BASE TABLE

`source_book_id int`, `source_book_title varchar(255)`, `local_book_id int`, `local_alias varchar(45)`, `reference_mode enum('exact','source-entry','crosswalk','unresolved')`, `lastmod datetime`

- `hdith_book_mapping_local (local_book_id)`
- `PRIMARY (source_book_id)`
- Foreign key `local_book_id → books.id`

## hdith_book_reference_crosswalk

BASE TABLE

`source_book_id int`, `source_entry_id int`, `source_num varchar(45)`, `source_edition_num varchar(45)`, `local_hadith_id int`, `local_ref varchar(45)`, `similarity decimal(6,5)`, `is_supplementary tinyint(1)`, `lastmod datetime`

- `hdith_crosswalk_hadith (local_hadith_id)`
- `hdith_crosswalk_local (source_book_id,local_hadith_id)`
- `PRIMARY (source_book_id,source_entry_id,local_hadith_id)`
- Foreign key `local_hadith_id → hadiths.id`

## hdith_hadith_grades

BASE TABLE

`id bigint`, `hadith_id int`, `ordinal smallint unsigned`, `source_slug varchar(32)`, `grader varchar(255)`, `grader_en varchar(255)`, `grader_source_id int`, `grade text`, `grade_en text`, `grade_category_id int`, `grade_color varchar(40)`, `source_name varchar(255)`, `source_id int`, `book_page varchar(64)`, `source_driver varchar(32)`, `source_url varchar(512)`

- `hdith_grade_hadith (hadith_id,ordinal)`
- `hdith_grade_name_lookup (grader,id)`
- `hdith_grade_source (hadith_id,source_slug)`
- `hdith_grade_source_lookup (grader_source_id,id)`
- `PRIMARY (id)`
- Foreign key `hadith_id → hadiths.id`

## hdith_hadith_links

BASE TABLE

`id bigint`, `hadith_id int`, `link_type enum('takhrij','shahid','similar')`, `source_book_id int`, `source_book_title varchar(255)`, `source_entry_id int`, `source_num varchar(45)`, `label varchar(255)`, `source_body_start mediumtext`, `internal_hadith_id int`, `internal_ref varchar(96)`, `source_url varchar(512)`

- `hdith_link_internal (internal_hadith_id)`
- `hdith_link_source (hadith_id,link_type,source_entry_id)`
- `hdith_link_source_book (source_book_id)`
- `hdith_link_source_entry (source_book_id,source_entry_id)`
- `PRIMARY (id)`
- Foreign key `hadith_id → hadiths.id`
- Foreign key `internal_hadith_id → hadiths.id`

## hdith_hadith_metadata

BASE TABLE

`hadith_id int`, `source_book_slug varchar(16)`, `source_entry_id int`, `source_reference varchar(45)`, `source_edition_reference varchar(45)`, `attribution varchar(64)`, `chain_type varchar(128)`, `narrator text`, `narrator_en text`, `source_isnad_html mediumtext`, `gharib_json json`, `takhrij_json json`, `shawahid_json json`, `source_checksum char(64)`, `lastmod datetime`

- `hdith_metadata_source (source_book_slug,source_entry_id)`
- `PRIMARY (hadith_id)`
- Foreign key `hadith_id → hadiths.id`

## hdith_hadith_narrators

BASE TABLE

`hadith_id int`, `narrator_id int`, `ordinal smallint unsigned`, `formula varchar(255)`, `flags_json json`

- `hdith_hn_narrator (narrator_id)`
- `PRIMARY (hadith_id,ordinal)`
- Foreign key `hadith_id → hadiths.id`
- Foreign key `narrator_id → hdith_narrators.id`

## hdith_hadith_sharh

BASE TABLE

`id bigint`, `hadith_id int`, `ordinal smallint unsigned`, `source_id int`, `source_entry_id int`, `chapter varchar(512)`, `page_num int`, `title varchar(255)`, `title_en varchar(255)`, `text longtext`, `text_en longtext`, `format varchar(8)`, `source_url varchar(512)`, `book_id int`, `content_updated_at datetime(3)`

- `hdith_sharh_entry (hadith_id,source_id,source_entry_id)`
- `hdith_sharh_source (source_id)`
- `hdith_sharh_text (text)`
- `PRIMARY (id)`
- `sharh_managed_book (book_id)`
- Foreign key `hadith_id → hadiths.id`
- Foreign key `source_id → hdith_sharh_sources.id`

## hdith_hadith_subjects

BASE TABLE

`hadith_id int`, `subject_id int`

- `hdith_hs_subject (subject_id)`
- `PRIMARY (hadith_id,subject_id)`
- Foreign key `hadith_id → hadiths.id`
- Foreign key `subject_id → hdith_subjects.id`

## hdith_narrator_search

BASE TABLE

`search_ar varchar(255)`, `value_ar varchar(255)`, `value_en varchar(255)`, `search_en varchar(255)`, `usage_count int`, `generation char(32)`, `updated_at timestamp`

- `narrator_search_en (search_en)`
- `PRIMARY (search_ar)`

## hdith_narrators

BASE TABLE

`id int`, `source_slug varchar(32)`, `name varchar(255)`, `name_tashkil text`, `name_ala_lc text`, `fullname text`, `reliability varchar(255)`, `generation_name varchar(255)`, `death_text varchar(255)`, `source_url varchar(512)`

- `hdith_narrator_source (source_slug)`
- `PRIMARY (id)`

## hdith_sharh_sources

BASE TABLE

`id int`, `source_book_id int`, `title varchar(255)`, `title_en varchar(255)`, `author varchar(255)`, `source_url varchar(512)`

- `hdith_sharh_book (source_book_id)`
- `PRIMARY (id)`

## hdith_subjects

BASE TABLE

`id int`, `source_slug varchar(32)`, `title varchar(255)`, `source_url varchar(512)`

- `hdith_subject_source (source_slug)`
- `PRIMARY (id)`

## hdith_toc_sharh

BASE TABLE

`id bigint`, `toc_id int`, `ordinal smallint unsigned`, `source_id int`, `source_entry_id int`, `page_num int`, `title varchar(255)`, `title_en varchar(255)`, `text longtext`, `text_en longtext`, `format varchar(8)`, `source_url varchar(512)`, `book_id int`, `content_updated_at datetime(3)`

- `hdith_toc_sharh_entry (toc_id,source_id,source_entry_id)`
- `hdith_toc_sharh_source (source_id)`
- `PRIMARY (id)`
- `sharh_managed_book (book_id)`
- Foreign key `source_id → hdith_sharh_sources.id`
- Foreign key `toc_id → toc.id`

## hdith_virtual_sharh_links

BASE TABLE

`sharh_id bigint`, `virtual_id int`, `source_number int`

- `PRIMARY (sharh_id)`
- `virtual_sharh_entry (virtual_id)`
- Foreign key `sharh_id → hdith_hadith_sharh.id`
- Foreign key `virtual_id → hadiths_virtual.id`

## islamweb_history_source_entries

BASE TABLE

`book_id int`, `source_page_id int`, `item_id int`, `source_url varchar(500)`, `source_json json`

- `islamweb_history_item (item_id)`
- `PRIMARY (book_id,source_page_id)`

## languages

BASE TABLE

`code varchar(16)`, `label varchar(96)`, `dir varchar(3)`, `script varchar(64)`, `font_class varchar(64)`, `sort_order int`, `enabled tinyint(1)`, `createdAt datetime`, `updatedAt datetime`

- `ndx_languages_enabled_label (enabled,label)`
- `PRIMARY (code)`

## log

BASE TABLE

`id int`, `logtime datetime`, `message varchar(512)`

- `PRIMARY (id)`

## quran_ayah_memorization

BASE TABLE

`id bigint unsigned`, `user_uid varchar(128)`, `surah_number smallint unsigned`, `ayah_number smallint unsigned`, `lifecycle_state enum('later','learning','weak','review','relearning','suspended','core')`, `learning_progress enum('started','partial','nearly_memorized')`, `learning_started_at datetime`, `learning_last_worked_at datetime`, `fully_memorized_at datetime`, `stability decimal(12,6)`, `difficulty decimal(10,6)`, `last_reviewed_at datetime`, `next_review_at datetime`, `review_count int unsigned`, `lapse_count int unsigned`, `consecutive_successes int unsigned`, `last_grade enum('again','hard','good','easy')`, `relearning_step tinyint unsigned`, `suspended_at datetime`, `row_version int unsigned`, `migration_source_page smallint unsigned`, `migrated_from_page_at datetime`, `created_at datetime`, `updated_at datetime`, `suspended_from_state enum('later','learning','weak','review','relearning','core')`, `fsrs_state tinyint unsigned`, `fsrs_scheduled_days int unsigned`, `fsrs_learning_steps smallint unsigned`, `fsrs_version tinyint unsigned`

- `due_ayahs (user_uid,lifecycle_state,next_review_at)`
- `fsrs_due_ayahs (user_uid,lifecycle_state,fsrs_state,next_review_at)`
- `lifecycle_collection (user_uid,lifecycle_state,surah_number,ayah_number)`
- `PRIMARY (id)`
- `progress_user_order (user_uid,surah_number,ayah_number,lifecycle_state,fsrs_state,next_review_at,review_count)`
- `reviewed_recent (user_uid,last_reviewed_at,surah_number,ayah_number)`
- `uq_quran_ayah_memorization (user_uid,surah_number,ayah_number)`

## quran_ayah_review_history

BASE TABLE

`id bigint unsigned`, `user_uid varchar(128)`, `surah_number smallint unsigned`, `ayah_number smallint unsigned`, `reviewed_at datetime`, `grade enum('again','hard','good','easy')`, `lifecycle_state_before enum('later','learning','weak','review','relearning','suspended','core')`, `lifecycle_state_after enum('later','learning','weak','review','relearning','suspended','core')`, `scheduled_interval int unsigned`, `actual_elapsed_time decimal(10,3)`, `duration_seconds int unsigned`, `mistake_count int unsigned`, `prompt_count int unsigned`, `session_id varchar(64)`, `created_at datetime`, `attempt_token char(36)`, `memory_before json`, `session_item_before json`

- `fsrs_optimizer_history (user_uid,surah_number,ayah_number,reviewed_at,grade)`
- `history_stats_cover (user_uid,reviewed_at,duration_seconds)`
- `PRIMARY (id)`
- `session_history (user_uid,session_id,reviewed_at)`
- `undo_attempt (user_uid,attempt_token)`

## quran_ayah_review_session_items

BASE TABLE

`id bigint unsigned`, `session_id char(36)`, `user_uid varchar(128)`, `surah_number smallint unsigned`, `ayah_number smallint unsigned`, `source_state enum('learning','relearning','weak','review','core','suspended')`, `queue_position int unsigned`, `item_state enum('queued','retry_pending','reviewed','skipped')`, `attempts tinyint unsigned`, `created_at datetime`, `updated_at datetime`, `current_token char(36)`, `presented_at datetime`, `last_attempt_token char(36)`, `last_attempt_grade enum('again','hard','good','easy','skip')`, `last_retry_queued tinyint(1)`, `unit_key varchar(64)`

- `PRIMARY (id)`
- `session_queue (session_id,item_state,queue_position)`
- `uq_session_ayah (session_id,surah_number,ayah_number)`

## quran_ayah_review_sessions

BASE TABLE

`session_id char(36)`, `user_uid varchar(128)`, `scheduled_limit smallint unsigned`, `relearning_limit smallint unsigned`, `time_budget_minutes smallint unsigned`, `review_mode enum('individual','connected')`, `scheduled_reviewed smallint unsigned`, `relearning_reviewed smallint unsigned`, `started_at datetime`, `completed_at datetime`, `created_at datetime`, `updated_at datetime`, `learning_limit smallint unsigned`, `weak_limit smallint unsigned`, `memorized_limit smallint unsigned`, `learning_reviewed smallint unsigned`, `weak_reviewed smallint unsigned`, `memorized_reviewed smallint unsigned`, `session_mode enum('regular','surah','page','passage')`, `review_surah_number smallint unsigned`, `review_page_limit smallint unsigned`, `paused_at datetime`, `ended_at datetime`, `review_page_number smallint unsigned`, `undo_attempt_token char(36)`, `review_unit enum('ayah','passage')`, `continue_forward tinyint(1)`, `review_cursor_page smallint unsigned`, `review_cursor_ref varchar(16)`

- `active_user_session (user_uid,completed_at,started_at,session_id)`
- `paused_user_session (user_uid,completed_at,paused_at,session_id)`
- `PRIMARY (session_id)`

## quran_commentary_introductions

BASE TABLE

`bookId int`, `surah smallint unsigned`, `introduction longtext`, `introduction_en longtext`, `created timestamp`, `lastmod timestamp`

- `ndx_quran_commentary_introductions_surah (surah)`
- `PRIMARY (bookId,surah)`

## quran_corpus_script_words

BASE TABLE

`script_slug varchar(32)`, `surah smallint`, `ayah smallint`, `word smallint`, `source_id int`, `text varchar(128)`

- `ndx_quran_corpus_script_word_ayah (script_slug,surah,ayah)`
- `PRIMARY (script_slug,surah,ayah,word)`
- `uq_quran_corpus_script_word_source (script_slug,source_id)`

## quran_corpus_words

BASE TABLE

`id int`, `surah smallint`, `ayah smallint`, `word smallint`, `corpus_id varchar(16)`, `text varchar(128)`, `text_alt varchar(128)`, `ayah_text_simple mediumtext`, `simple_text varchar(255)`, `parts_of_speech varchar(255)`, `meaning_en varchar(255)`, `lemma varchar(128)`, `root varchar(64)`, `pos varchar(32)`, `stem varchar(128)`, `grammar_pos varchar(32)`, `grammar_parts_of_speech varchar(255)`, `grammar_stem varchar(128)`, `prefix1 varchar(64)`, `prefix2 varchar(64)`, `prefix3 varchar(64)`, `prefix4 varchar(64)`, `suffix1 varchar(64)`, `suffix2 varchar(64)`, `suffix3 varchar(64)`, `grammar_prefix1 varchar(64)`, `grammar_prefix2 varchar(64)`, `grammar_prefix3 varchar(64)`, `grammar_prefix4 varchar(64)`, `grammar_suffix1 varchar(64)`, `grammar_suffix2 varchar(64)`, `grammar_suffix3 varchar(64)`, `created timestamp`

- `ndx_quran_corpus_ref (surah,ayah)`
- `PRIMARY (id)`
- `uq_quran_corpus_word (surah,ayah,word)`

## quran_mushaf_info

BASE TABLE

`id smallint`, `name varchar(255)`, `number_of_pages smallint`, `lines_per_page smallint`, `font_name varchar(128)`, `updated timestamp`

- `PRIMARY (id)`

## quran_mushaf_pages

BASE TABLE

`page_number smallint`, `line_number smallint`, `line_type varchar(16)`, `is_centered tinyint(1)`, `first_word_id int`, `last_word_id int`, `surah_number smallint`

- `ndx_quran_mushaf_word_range (first_word_id,last_word_id)`
- `PRIMARY (page_number,line_number)`

## quran_mushaf_sections

BASE TABLE

`surah smallint`, `h2 smallint`, `start_ayah smallint`, `page_number smallint`, `updated timestamp`

- `ndx_quran_mushaf_section_page (page_number)`
- `PRIMARY (surah,h2)`

## quran_mushaf_words

BASE TABLE

`global_word_id int`, `surah smallint`, `ayah smallint`, `word smallint`, `corpus_word_id int`, `source_text varchar(128)`, `source_meaning_en varchar(128)`, `source_grammar varchar(128)`, `is_ayah_marker tinyint(1)`

- `ndx_quran_mushaf_ref (surah,ayah,word)`
- `PRIMARY (global_word_id)`

## quran_mutashabihat_occurrences

BASE TABLE

`phrase_id int unsigned`, `hadith_id int`, `ayah_phrase_ordinal smallint unsigned`, `occurrence_ordinal smallint unsigned`, `word_from smallint unsigned`, `word_to smallint unsigned`

- `ndx_quran_mutashabihat_ayah (hadith_id,ayah_phrase_ordinal)`
- `PRIMARY (phrase_id,hadith_id,occurrence_ordinal)`
- Foreign key `hadith_id → hadiths.id`
- Foreign key `phrase_id → quran_mutashabihat_phrases.id`

## quran_mutashabihat_phrases

BASE TABLE

`id int unsigned`, `source_hadith_id int`, `source_word_from smallint unsigned`, `source_word_to smallint unsigned`, `surah_count smallint unsigned`, `ayah_count smallint unsigned`, `occurrence_count smallint unsigned`, `updated timestamp`

- `ndx_quran_mutashabihat_source (source_hadith_id)`
- `PRIMARY (id)`
- Foreign key `source_hadith_id → hadiths.id`

## quran_recitation_segments

BASE TABLE

`recitation_id int`, `surah smallint`, `ayah smallint`, `start_ms int`, `end_ms int`

- `ndx_quran_recitation_segments_range (recitation_id,surah,start_ms)`
- `PRIMARY (recitation_id,surah,ayah)`
- Foreign key `recitation_id → quran_recitation_tracks.recitation_id`
- Foreign key `surah → quran_recitation_tracks.surah`

## quran_recitation_tracks

BASE TABLE

`recitation_id int`, `surah smallint`, `audio_url varchar(1024)`, `duration_ms int`

- `PRIMARY (recitation_id,surah)`
- Foreign key `recitation_id → quran_recitations.id`

## quran_recitations

BASE TABLE

`id int`, `slug varchar(64)`, `name varchar(128)`, `reciter_name varchar(128)`, `source varchar(255)`, `audio_base_url varchar(1024)`, `surah_audio_pattern varchar(128)`, `ordinal smallint`, `enabled tinyint(1)`, `updated timestamp`

- `ndx_quran_recitations_slug (slug)`
- `PRIMARY (id)`

## sharh_book_mappings

BASE TABLE

`source_id int`, `source_title varchar(255)`, `book_id int`

- `PRIMARY (source_id,source_title)`
- `sharh_book_id (book_id)`

## sirah_source_entries

BASE TABLE

`book_id int`, `source_entry_id int`, `item_id int`, `source_url varchar(255)`, `source_json json`

- `PRIMARY (book_id,source_entry_id)`
- `sirah_item (item_id)`

## tags

BASE TABLE

`id int`, `text_en varchar(45)`, `text varchar(90)`, `description mediumtext`, `cnt_used int`

- `id_UNIQUE (id)`
- `PRIMARY (id)`
- `undx_text (text)`
- `undx_text_en (text_en)`

## toc

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `level tinyint(1)`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `title_en mediumtext`, `title mediumtext`, `intro_en longtext`, `intro longtext`, `start varchar(15)`, `end varchar(15)`, `start0 decimal(10,3)`, `end0 decimal(10,3)`, `count int`, `lastmod datetime`, `lastfixed datetime`, `lastmod_user varchar(45)`, `surah_ayahs int`, `surah_revelation varchar(16)`, `surah_aliases json`, `quran_subdivision varchar(16)`, `quran_verse_mapping json`

- `fk_toc_book_idx (bookId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_h1 (id,bookId,level,h1)`
- `ndx_h12 (bookId,level,h1,h2,id)`
- `ndx_h123 (bookId,level,h1,h2,h3,id)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_ordinal (ordinal)`
- `ndx_start0 (start0)`
- `ndx_toc (bookId,level)`
- `ndx_toc1 (bookId,level,h1,id)`
- `ndx_toc2 (bookId,level,h2,id)`
- `ndx_toc3 (bookId,level,h3,id)`
- `ndx_toc4 (bookId,level,h3,h2,h1,id)`
- `PRIMARY (id)`
- `undx_toc (id)`
- Foreign key `bookId → books.id`

## user_content_translations

BASE TABLE

`id bigint`, `user_uid varchar(128)`, `item_type varchar(32)`, `item_id varchar(128)`, `target_language varchar(16)`, `mode varchar(32)`, `source_hash char(64)`, `content_json json`, `model varchar(128)`, `points_charged int`, `createdAt datetime`, `updatedAt datetime`

- `fk_user_content_translations_language (target_language)`
- `ndx_user_content_translation (user_uid,item_type,item_id,target_language,mode,source_hash)`
- `ndx_user_content_translation_item (item_type,item_id,target_language)`
- `ndx_user_content_translations_index_latest (item_type,mode,target_language,item_id,updatedAt,id)`
- `PRIMARY (id)`
- Foreign key `target_language → languages.code`

## user_notebook

BASE TABLE

`user_uid varchar(128)`, `source_key varchar(191)`, `source_title varchar(500)`, `source_url varchar(1000)`, `markdown mediumtext`, `version int unsigned`, `updated_at datetime(3)`, `search_text mediumtext`, `search_tags mediumtext`, `tags mediumtext`, `title varchar(500)`, `created_at datetime(3)`

- `notebook_updated (user_uid,updated_at)`
- `PRIMARY (user_uid,source_key)`

## user_notebook_attachments

BASE TABLE

`user_uid varchar(128)`, `source_key varchar(191)`, `target_key varchar(191)`

- `notebook_attachment_target (user_uid,target_key)`
- `PRIMARY (user_uid,source_key,target_key)`

## user_notebook_authors

BASE TABLE

`user_uid varchar(128)`, `name varchar(255)`, `photo varchar(2048)`

- `PRIMARY (user_uid)`

## user_notebook_creations

BASE TABLE

`user_uid varchar(128)`, `file_id varchar(128)`, `recorded_at timestamp`

- `PRIMARY (user_uid,file_id)`

## user_notebook_drive

BASE TABLE

`user_uid varchar(128)`, `google_sub varchar(128)`, `token_cipher mediumtext`, `folder_id varchar(128)`, `migrated tinyint`

- `PRIMARY (user_uid)`

## user_notebook_drive_files

BASE TABLE

`user_uid varchar(128)`, `source_key varchar(191)`, `file_id varchar(128)`

- `PRIMARY (user_uid,source_key)`

## user_notebook_link_modes

BASE TABLE

`user_uid varchar(128)`, `source_key varchar(191)`

- `PRIMARY (user_uid,source_key)`

## user_notebook_shares

BASE TABLE

`user_uid varchar(128)`, `source_key varchar(191)`, `token char(64)`, `drive_file_url varchar(512)`

- `PRIMARY (user_uid,source_key)`
- `token (token)`

## user_payment_profiles

BASE TABLE

`user_uid varchar(128)`, `user_email varchar(255)`, `stripe_customer_id varchar(255)`, `stripe_mode varchar(16)`, `default_payment_method varchar(255)`, `auto_recharge_enabled tinyint(1)`, `auto_recharge_threshold int`, `auto_recharge_package_id varchar(64)`, `last_payment_error text`, `createdAt datetime`, `updatedAt datetime`

- `ndx_user_payment_stripe_customer (stripe_customer_id)`
- `PRIMARY (user_uid)`

## user_point_balances

BASE TABLE

`user_uid varchar(128)`, `balance_points int`, `createdAt datetime`, `updatedAt datetime`

- `PRIMARY (user_uid)`

## user_point_ledger

BASE TABLE

`id bigint`, `user_uid varchar(128)`, `delta_points int`, `balance_after int`, `reason varchar(64)`, `reference_type varchar(64)`, `reference_id varchar(255)`, `metadata_json json`, `createdAt datetime`

- `ndx_user_point_ledger_user_created (user_uid,createdAt)`
- `ndx_user_point_reference (user_uid,reference_type,reference_id)`
- `PRIMARY (id)`

## user_profile_photos

BASE TABLE

`user_uid varchar(128)`, `photo varchar(2048)`, `gravatar varchar(255)`, `updated_at datetime(3)`

- `PRIMARY (user_uid)`

## user_settings

BASE TABLE

`user_uid varchar(128)`, `user_email varchar(255)`, `admin tinyint(1)`, `settings_json json`, `createdAt datetime`, `updatedAt datetime`

- `ndx_user_email (user_email)`
- `PRIMARY (user_uid)`

## v_hadiths

VIEW

`id int`, `hId int`, `tId int`, `doctype varchar(6)`, `book_type varchar(15)`, `path varchar(149)`, `ref varchar(126)`, `book_id int`, `book_ordinal int`, `book_alias varchar(80)`, `book_shortName_en varchar(120)`, `book_shortName varchar(120)`, `book_name_en longtext`, `book_name longtext`, `book_author longtext`, `book_virtual tinyint`, `level tinyint`, `h1_id int`, `h1 decimal(10,2)`, `h1_title_en longtext`, `h1_title longtext`, `h1_intro_en longtext`, `h1_intro longtext`, `h1_start varchar(15)`, `h1_count int`, `h2_id int`, `h2 decimal(10,2)`, `h2_title_en longtext`, `h2_title longtext`, `h2_intro_en longtext`, `h2_intro longtext`, `h2_start varchar(15)`, `h2_count int`, `h3_id int`, `h3 decimal(10,2)`, `h3_title_en longtext`, `h3_title longtext`, `h3_intro_en longtext`, `h3_intro longtext`, `h3_start varchar(15)`, `h3_count int`, `ordinal int`, `numInChapter decimal(10,2) unsigned`, `grade_id int`, `grade_grade_en varchar(45)`, `grade_grade varchar(45)`, `grader_id int`, `grader_shortName_en varchar(45)`, `grader_shortName varchar(45)`, `grader_name_en tinytext`, `grader_name tinytext`, `grade_grade_ids text`, `grade_grades text`, `verified tinyint`, `remark tinyint`, `numActual varchar(15)`, `num varchar(45)`, `num0 decimal(10,3)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `body_en mediumtext`, `footnote_en mediumtext`, `chain mediumtext`, `body mediumtext`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote mediumtext`, `text mediumtext`, `text_en mediumtext`, `tags mediumtext`, `books mediumtext`, `lastmod datetime`, `lastfixed datetime`, `highlight datetime`, `commented int`, `available_translation_languages json`


## v_hadiths_grades

VIEW

`id int`, `bookId int`, `grade_ids text`, `grades text`


## v_hadiths_virtual

VIEW

`id int`, `hId int`, `hId_ref int`, `doctype varchar(6)`, `path varchar(149)`, `ref_ref varchar(126)`, `book_id int`, `book_alias varchar(80)`, `book_shortName_en varchar(120)`, `book_shortName varchar(120)`, `book_name_en longtext`, `book_name longtext`, `book_author longtext`, `book_virtual tinyint`, `level tinyint`, `h1_id int`, `h1 decimal(10,2)`, `h1_title_en longtext`, `h1_title longtext`, `h1_intro_en longtext`, `h1_intro longtext`, `h1_start varchar(15)`, `h1_count int`, `h2_id int`, `h2 decimal(10,2)`, `h2_title_en longtext`, `h2_title longtext`, `h2_intro_en longtext`, `h2_intro longtext`, `h2_start varchar(15)`, `h2_count int`, `h3_id int`, `h3 decimal(10,2)`, `h3_title_en longtext`, `h3_title longtext`, `h3_intro_en longtext`, `h3_intro longtext`, `h3_start varchar(15)`, `h3_count int`, `ordinal int`, `numInChapter decimal(10,2)`, `num varchar(15)`, `num0 decimal(10,3)`, `book_alias_ref varchar(80)`, `book_shortName_en_ref varchar(120)`, `book_shortName_ref varchar(120)`, `book_name_en_ref longtext`, `book_name_ref longtext`, `book_author_ref longtext`, `level_ref tinyint`, `path_ref varchar(149)`, `h1_id_ref int`, `h1_ref decimal(10,2)`, `h1_title_en_ref longtext`, `h1_title_ref longtext`, `h1_intro_en_ref longtext`, `h1_intro_ref longtext`, `h1_start_ref varchar(15)`, `h1_count_ref int`, `h2_id_ref int`, `h2_ref decimal(10,2)`, `h2_title_en_ref longtext`, `h2_title_ref longtext`, `h2_intro_en_ref longtext`, `h2_intro_ref longtext`, `h2_start_ref varchar(15)`, `h2_count_ref int`, `h3_id_ref int`, `h3_ref decimal(10,2)`, `h3_title_en_ref longtext`, `h3_title_ref longtext`, `h3_intro_en_ref longtext`, `h3_intro_ref longtext`, `h3_start_ref varchar(15)`, `h3_count_ref int`, `ordinal_ref int`, `numInChapter_ref decimal(10,2) unsigned`, `grade_id int`, `grade_grade_en varchar(45)`, `grade_grade varchar(45)`, `grader_id int`, `grader_shortName_en varchar(45)`, `grader_shortName varchar(45)`, `grader_name_en tinytext`, `grader_name tinytext`, `verified tinyint`, `remark tinyint`, `numActual varchar(15)`, `num_ref varchar(45)`, `num0_ref decimal(10,3)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `body_en mediumtext`, `footnote_en mediumtext`, `note_en mediumtext`, `chain mediumtext`, `body mediumtext`, `footnote mediumtext`, `note mediumtext`, `tags mediumtext`, `books mediumtext`, `lastmod datetime`, `lastfixed datetime`, `highlight datetime`


## v_hadiths_virtual_snapshot

BASE TABLE

`id int`, `hId int`, `hId_ref int`, `doctype varchar(6)`, `path varchar(149)`, `ref_ref varchar(126)`, `book_id int`, `book_alias varchar(80)`, `book_shortName_en varchar(120)`, `book_shortName varchar(120)`, `book_name_en longtext`, `book_name longtext`, `book_author longtext`, `book_virtual tinyint`, `level tinyint`, `h1_id int`, `h1 decimal(10,2)`, `h1_title_en longtext`, `h1_title longtext`, `h1_intro_en longtext`, `h1_intro longtext`, `h1_start varchar(15)`, `h1_count int`, `h2_id int`, `h2 decimal(10,2)`, `h2_title_en longtext`, `h2_title longtext`, `h2_intro_en longtext`, `h2_intro longtext`, `h2_start varchar(15)`, `h2_count int`, `h3_id int`, `h3 decimal(10,2)`, `h3_title_en longtext`, `h3_title longtext`, `h3_intro_en longtext`, `h3_intro longtext`, `h3_start varchar(15)`, `h3_count int`, `ordinal int`, `numInChapter decimal(10,2)`, `num varchar(15)`, `num0 decimal(10,3)`, `book_alias_ref varchar(80)`, `book_shortName_en_ref varchar(120)`, `book_shortName_ref varchar(120)`, `book_name_en_ref longtext`, `book_name_ref longtext`, `book_author_ref longtext`, `level_ref tinyint`, `path_ref varchar(149)`, `h1_id_ref int`, `h1_ref decimal(10,2)`, `h1_title_en_ref longtext`, `h1_title_ref longtext`, `h1_intro_en_ref longtext`, `h1_intro_ref longtext`, `h1_start_ref varchar(15)`, `h1_count_ref int`, `h2_id_ref int`, `h2_ref decimal(10,2)`, `h2_title_en_ref longtext`, `h2_title_ref longtext`, `h2_intro_en_ref longtext`, `h2_intro_ref longtext`, `h2_start_ref varchar(15)`, `h2_count_ref int`, `h3_id_ref int`, `h3_ref decimal(10,2)`, `h3_title_en_ref longtext`, `h3_title_ref longtext`, `h3_intro_en_ref longtext`, `h3_intro_ref longtext`, `h3_start_ref varchar(15)`, `h3_count_ref int`, `ordinal_ref int`, `numInChapter_ref decimal(10,2) unsigned`, `grade_id int`, `grade_grade_en varchar(45)`, `grade_grade varchar(45)`, `grader_id int`, `grader_shortName_en varchar(45)`, `grader_shortName varchar(45)`, `grader_name_en tinytext`, `grader_name tinytext`, `verified tinyint`, `remark tinyint`, `numActual varchar(15)`, `num_ref varchar(45)`, `num0_ref decimal(10,3)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `body_en mediumtext`, `footnote_en mediumtext`, `note_en mediumtext`, `chain mediumtext`, `body mediumtext`, `footnote mediumtext`, `note mediumtext`, `tags mediumtext`, `books mediumtext`, `lastmod datetime`, `lastfixed datetime`, `highlight datetime`

- `idx_vhvs_book_h1_h2_h3_ordinal (book_id,h1,h2,h3,ordinal,id)`
- `idx_vhvs_book_h1_h2_ordinal (book_id,h1,h2,ordinal,id)`
- `idx_vhvs_book_h1_ordinal (book_id,h1,ordinal,id)`
- `idx_vhvs_book_ordinal (book_id,ordinal,id)`
- `idx_vhvs_hid (hId)`
- `idx_vhvs_id (id)`

## v_hadiths_virtual_snapshot_refresh_queue

BASE TABLE

`book_id int`, `requested_at datetime(6)`

- `PRIMARY (book_id)`

## v_tags

VIEW

`id int`, `text_en varchar(45)`, `text varchar(90)`, `description mediumtext`, `cnt_used bigint`


## v_toc

VIEW

`id int`, `hId int`, `tId int`, `doctype varchar(3)`, `ordinal int`, `level tinyint`, `ref varchar(149)`, `path varchar(149)`, `book_id int`, `book_ordinal int`, `book_alias varchar(80)`, `book_shortName_en varchar(120)`, `book_shortName varchar(120)`, `book_name_en longtext`, `book_name longtext`, `book_author longtext`, `book_virtual tinyint`, `h1_id int`, `h1 decimal(10,2)`, `h1_title_en longtext`, `h1_title longtext`, `h1_intro_en longtext`, `h1_intro longtext`, `h1_start varchar(15)`, `h1_count int`, `h2_id int`, `h2 decimal(10,2)`, `h2_title_en longtext`, `h2_title longtext`, `h2_intro_en longtext`, `h2_intro longtext`, `h2_start varchar(15)`, `h2_count int`, `h3_id int`, `h3 decimal(10,2)`, `h3_title_en longtext`, `h3_title longtext`, `h3_intro_en longtext`, `h3_intro longtext`, `h3_start varchar(15)`, `h3_count int`, `numInChapter decimal(10,2)`, `lastmod datetime`


## yqsirah_format_h_1794773737194

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794774336940

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794774480507

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794774645760

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794774890043

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794776629696

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794777193686

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794777725774

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794778004012

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794778907938

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794779167487

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_format_h_1794779407344

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_restore_h_20261115151359498

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_restore_s_20261115151359498

BASE TABLE

`book_id int`, `passage_number int`, `item_id int`, `content_sha256 char(64)`, `source_json json`

- `PRIMARY (book_id,passage_number)`
- `yqsirah_item (item_id)`

## yqsirah_separator_h_1794778651077

BASE TABLE

`id int`, `ordinal int`, `bookId int`, `tocId int`, `numInChapter decimal(10,2) unsigned`, `h1 decimal(10,2)`, `h2 decimal(10,2)`, `h3 decimal(10,2)`, `remark tinyint`, `num varchar(45)`, `numActual varchar(15)`, `num0 decimal(10,3)`, `highlight datetime`, `verified tinyint`, `gradeId int`, `graderId int`, `attributionId int`, `gradeText varchar(45)`, `title_en mediumtext`, `title mediumtext`, `part_en varchar(512)`, `part varchar(512)`, `chain_en mediumtext`, `chain mediumtext`, `body_en mediumtext`, `body mediumtext`, `body_start mediumtext`, `hasSupplementaryTransmissions tinyint(1)`, `body_ar_alt text`, `body_indopak mediumtext`, `body_warsh mediumtext`, `sajda tinyint(1)`, `footnote_en mediumtext`, `footnote mediumtext`, `tags mediumtext`, `books mediumtext`, `text_en mediumtext`, `text mediumtext`, `requested int`, `commented int`, `available_translation_languages json`, `likes int`, `back_ref int`, `temp_trans tinyint`, `search_chain mediumtext`, `search_body mediumtext`, `search_text mediumtext`, `lastfixed datetime`, `lastmod datetime`, `narrators mediumtext`, `lastmod_user varchar(45)`

- `ndx_attributionId (attributionId)`
- `ndx_bk_orda (bookId,ordinal)`
- `ndx_bk_ordd (bookId,ordinal)`
- `ndx_bookId (bookId)`
- `ndx_commented (commented)`
- `ndx_gpt (id,tocId,gradeId,graderId)`
- `ndx_gradeId (gradeId)`
- `ndx_graderId (graderId)`
- `ndx_h1 (h1)`
- `ndx_h2 (h2)`
- `ndx_h3 (h3)`
- `ndx_hadith (bookId,num)`
- `ndx_hadith0 (num0,bookId)`
- `ndx_hadith_h1_order (bookId,h1,ordinal)`
- `ndx_hadith_h2_order (bookId,h1,h2,ordinal)`
- `ndx_hadith_h3_order (bookId,h1,h2,h3,ordinal)`
- `ndx_hadith_toc (bookId,h1,h2,h3)`
- `ndx_highlight (highlight)`
- `ndx_id_highlight (id,highlight)`
- `ndx_join (bookId,gradeId,h1,h2,numInChapter,num0)`
- `ndx_lastfixed (lastfixed)`
- `ndx_lastmod (lastmod)`
- `ndx_num0 (num0,bookId)`
- `ndx_numChap (numInChapter)`
- `ndx_numInChap (bookId,h1,numInChapter)`
- `ndx_ordinal (ordinal)`
- `ndx_part (part)`
- `ndx_remark (remark)`
- `ndx_requested (requested)`
- `ndx_temp_trans (temp_trans)`
- `ndx_toc (tocId)`
- `ndx_tocnum (tocId,num0)`
- `ndx_verified (verified)`
- `PRIMARY (id)`
- `undx_hadith (id)`

## yqsirah_source_entries

BASE TABLE

`book_id int`, `passage_number int`, `item_id int`, `content_sha256 char(64)`, `source_json json`

- `PRIMARY (book_id,passage_number)`
- `yqsirah_item (item_id)`

INSERT INTO tenants (id,name,created_at,updated_at) VALUES
('10000000-0000-0000-0000-000000000001','Synthetic workspace A',now(),now()),
('20000000-0000-0000-0000-000000000001','Synthetic workspace B',now(),now());
INSERT INTO users (id,display_name,email,time_zone_id,created_at,updated_at) VALUES
('10000000-0000-0000-0000-000000000002','Synthetic author A','a@example.invalid','UTC',now(),now()),
('20000000-0000-0000-0000-000000000002','Synthetic author B','b@example.invalid','UTC',now(),now());
INSERT INTO tenant_memberships (id,tenant_id,user_id,role,joined_at) VALUES
('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','OWNER',now()),
('20000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','OWNER',now());
INSERT INTO books (id,tenant_id,owner_user_id,title,status,created_at,updated_at) VALUES
('10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Synthetic book A','PLANNING',now(),now()),
('20000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','Synthetic book B','PLANNING',now(),now());
INSERT INTO sections (id,book_id,title,type,sort_order,created_at,updated_at) VALUES
('10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000004','Synthetic section','PART',0,now(),now()),
('20000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000004','Synthetic section','PART',0,now(),now());
INSERT INTO chapters (id,book_id,section_id,title,sort_order,created_at,updated_at) VALUES
('10000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000005','Synthetic chapter',0,now(),now()),
('20000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000005','Synthetic chapter',0,now(),now());
INSERT INTO scenes (id,book_id,chapter_id,title,content_text,status,sort_order,word_count,content_revision,created_at,updated_at) VALUES
('10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000006','Synthetic scene A','Synthetic alpha','DRAFT',0,2,2,now(),now()),
('20000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000006','Synthetic scene B','Synthetic beta','DRAFT',0,2,1,now(),now());
INSERT INTO scene_versions (id,book_id,scene_id,original_scene_id,scene_title_snapshot,content_text,word_count,source,content_hash,created_at) VALUES
('10000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000007','Synthetic scene A','Synthetic earlier',2,'MANUAL_SAVE',repeat('a',64),now());
INSERT INTO book_word_count_events (id,book_id,scene_id,original_scene_id,scene_title_snapshot,event_type,productive_word_delta,manuscript_word_delta,idempotency_key,content_revision_before,content_revision_after,created_at,actor_user_id,progress_date,daily_rollup_applied) VALUES
('10000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000007','Synthetic scene A','CONTENT_SAVE',2,2,'10000000-0000-0000-0000-000000000010',1,2,now(),'10000000-0000-0000-0000-000000000002',current_date,false);

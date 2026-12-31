-- Lot 22d — notifications « nouveau message ».
-- Aucun changement de schéma : les notifications de messagerie utilisent la
-- table `notifications` (lot 12, type `message_received`). Seul un index
-- partiel accélère le dédoublonnage : une seule notification non lue par
-- destinataire et par fil (payload->>'thread_id').

create index if not exists notifications_message_unread_idx
  on public.notifications (school_id, user_id, ((payload ->> 'thread_id')))
  where type = 'message_received' and read_at is null;

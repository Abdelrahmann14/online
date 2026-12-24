-- Plain-text transcript of a video, pasted by staff (e.g. copied from
-- NotebookLM or YouTube Studio). Lines may start with a timestamp like
-- 01:23 or [1:02:03]; the student page then syncs them with playback.
alter table video add column transcript text;

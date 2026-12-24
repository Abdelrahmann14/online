-- What the assistant looked up for an answer (the model's tool calls and their
-- results, OpenAI message format), sent back with the conversation so later
-- answers stay grounded in the same data. Assistant rows only; null = none.
alter table assistant_message add column tools jsonb;

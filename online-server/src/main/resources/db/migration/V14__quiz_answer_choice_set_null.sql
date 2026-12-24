-- Editing a question replaces its choices (delete + insert). quiz_answer.choice_id
-- pointed at choice with NO ACTION, so editing a question that a student already
-- answered failed. The answer row stays (history); only its choice link empties.
-- choice_id is already nullable (V1).

alter table quiz_answer alter column choice_id drop not null;
alter table quiz_answer drop constraint if exists quiz_answer_choice_id_fkey;
alter table quiz_answer add constraint quiz_answer_choice_id_fkey
    foreign key (choice_id) references choice(id) on delete set null;

-- The SET NULL lookup runs on every choice delete; index it.
create index if not exists quiz_answer_choice_id_idx on quiz_answer(choice_id);

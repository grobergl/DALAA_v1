-- A teacher's own OpenRouter key is now an advanced setting a super admin
-- turns on (D-053): ai_accounts.own_key_allowed, or their department's.
-- Teachers already paying with their own key keep it.
update ai_accounts set own_key_allowed = true where billing = 'own_key' and not own_key_allowed;

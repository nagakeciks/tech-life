UPDATE interview_invitations
SET company_id = CASE
  WHEN track_id = 'it-support' THEN 'northstar-it-services'
  ELSE 'nexa-technologies'
END;

UPDATE interview_attempts
SET company_id = CASE
  WHEN track_id = 'it-support' THEN 'northstar-it-services'
  ELSE 'nexa-technologies'
END;

UPDATE interview_invitations
SET payload = json_set(
  payload,
  '$.companyId', company_id,
  '$.interviewMode', COALESCE(json_extract(payload, '$.interviewMode'), 'onsite')
)
WHERE json_extract(payload, '$.companyId') IS NULL;

UPDATE interview_attempts
SET payload = json_set(
  payload,
  '$.companyId', company_id,
  '$.interviewMode', COALESCE(json_extract(payload, '$.interviewMode'), 'onsite')
)
WHERE json_extract(payload, '$.companyId') IS NULL;

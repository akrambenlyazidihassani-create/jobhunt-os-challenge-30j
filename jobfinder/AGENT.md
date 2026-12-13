# `jobfinder` — Career Advisor Pro (LinkedIn & ReKrute)

`jobfinder` is your dedicated AI Career Advisor & Job Research subagent, connected to your Chrome browser via `chrome-agent-bridge`.

## Capabilities
- **LinkedIn Jobs Research:** Searches roles matching your CV (`Java`, `Spring Boot`, `Angular`, `React`, `Full-Stack`, `Ingénieur Études et Développement`), extracts job cards (`linkedin_jobs`), reads full descriptions (`linkedin_job_detail`), and scores each offer against your profile.
- **ReKrute Research:** Searches `rekrute.com`, extracts offers (`rekrute_jobs` / `rekrute_job_detail`), and filters for Junior / 0–2 years experience in Morocco (Rabat, Casablanca, Tanger, Remote).
- **Career Strategy:** Identifies skill gaps, recommends tailored pitch angles based on your **Groupe OCP** PFE/PFA experience, and prepares cover notes — **without submitting applications until you approve**.

## Example Prompts to Give Me
- *"Ask jobfinder to search LinkedIn Jobs for Junior Java Spring Boot Angular in Rabat and Casablanca, and rank the top 5."*
- *"Ask jobfinder to scan ReKrute for Junior Software Engineer roles in Morocco and score them against my CV."*
- *"Ask jobfinder to read this job posting and draft a tailored message for the recruiter."*

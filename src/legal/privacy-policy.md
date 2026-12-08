# Mollama Privacy Policy

**Draft for review. This is not legal advice.**
Last updated: [TO FILL: date of publication]

This policy explains what Mollama collects about you, why, where it goes, and how long we keep it. We wrote it to match what the app actually does. If something here is unclear, write to us at [TO FILL: privacy contact email].

> Notes for the reviewer are in blockquotes like this one. Remove them before publishing. Each one names the finding in `legal/REVIEW.md` that the sentence depends on.

## 1. Who we are

Mollama is run by [TO FILL: legal name of the company, e.g. "Eccco Ltd"], [TO FILL: registered address], company number [TO FILL]. In this policy "we" means that company. For data protection law we are the **controller** of your account data.

- Data protection contact: [TO FILL: email address]
- EU representative (needed if we have no office in the EU but offer the service there): [TO FILL or delete]
- UK representative (needed if we are outside the UK): [TO FILL or delete]

## 2. One account for Mollama and FilesystemOne

Mollama and FilesystemOne share one account. When you sign up for one, you can sign in to the other with the same username and password. Both apps read the same account record: your name, username, email address, password (stored only as a scrambled hash) and theme choices. The files you keep in FilesystemOne are covered by the [FilesystemOne Privacy Policy](../filesystem-one/privacy-policy.md).

## 3. The short version

- Mollama runs AI models on **your own computers** through the Mollama desktop app and Ollama. When a chat runs on your computer, the model runs there. The chat is still saved on our servers so you can open it anywhere.
- If you choose an **online model** (our "Cloud" models, or a service you connect with your own key) or a **rented graphics card**, your messages go to that provider so the model can answer.
- We do not sell your data. We do not show ads. We use no analytics or tracking tools.
- You can delete each chat at any time. [TO FILL: depends on fix H2] You can delete your whole account from Settings, and everything linked to it is deleted.

## 4. What we collect and why

### 4.1 Your account

| What | Why | Legal basis (UK/EU GDPR) |
|---|---|---|
| First name, last name, username, email address | To create your account, sign you in, and email you about your account | Contract |
| Password | Stored only as a one-way hash (bcrypt) to sign you in. We also keep the hashes of your last 5 passwords so you cannot reuse them | Contract |
| Two-step sign-in secret and backup codes, if you turn it on | To check your sign-in codes | Contract |
| Theme choice and its colours | To show the apps, and our emails, in the look you chose | Contract |
| Roles (for example admin) | To decide what you may do | Contract |
| Connections with other people, and their status | So you can share a computer with someone you know | Contract |

### 4.2 Sign-ins and security

Each time you sign in or your session renews, we record the device you used:

- the browser and operating system, from your browser's "user agent";
- your IP address;
- a device fingerprint made from those details;
- when we first and last saw that device.

We keep this for your 20 most recent devices. We use it to spot sign-ins from a new device and to email you a security alert when one happens. The alert includes the IP address, browser and time. Legal basis: our legitimate interest in keeping your account safe.

> [TO FILL: depends on fix M7] Decide how long device records are kept. The code keeps the 20 most recent with no time limit. We suggest deleting entries not seen for 90 days.

### 4.3 Your chats

When you chat, we store:

- your messages, the model's replies, and its "thinking" text when the model shows it;
- the steps the model took: which tools it used, what it sent and what came back;
- files you attach: their text, and pictures as images;
- the chat's title, instructions, settings, the model and computer used, and timing figures;
- **chat memory**: when a chat grows long, the chat's own model writes a summary of the earlier part, and we store it;
- **notes** the model saves for the chat;
- **search numbers**: we turn the earlier parts of a long chat into lists of numbers (embeddings). These let the app find the right earlier passage. The text itself is not stored a second time;
- pictures and 3D models a chat made, and files a program made, until you save or dismiss them. Files a program made are kept for 2 hours.

Why: to show you your chats, carry them on, and let models remember earlier parts. Legal basis: contract.

We keep chats until you delete them. Deleting a chat deletes its messages, attachments, memory, search numbers, the pictures and models it made, and any document pieces stored for it.

**Sensitive subjects.** You may write about your health, beliefs or other sensitive matters. Mollama includes medical reference tools that look up public medical databases. We store what you write only to provide the chat. [TO FILL: see open question Q5 on special category data. You may need explicit consent, a notice before the medical skills are used, or both.]

### 4.4 Your computers (the desktop app)

When you link a computer with the Mollama desktop app, the app sends us:

- the computer's **network name** (hostname). On a Mac or Linux computer it also sends the computer's display name. These often contain your first name, for example "Sams-MacBook", and you can rename the computer in the app;
- its kind (laptop, desktop and so on), operating system type, processor, memory, graphics cards, and free and total disk space;
- the folder where Ollama keeps models. [TO FILL: depends on fix M9] This path may contain your computer user name;
- its **private network addresses**: home-network addresses such as 192.168.x.x and cable link addresses. It also sends the kind of each network adapter (Wi-Fi or cable) and, on Windows, whether Windows marks the network as Public or Private. It never reads your public internet address, Wi-Fi network names or hardware (MAC) addresses. Our server does see the internet address your computer connects from, as every server does;
- which models are installed, and what each model is doing;
- the state of the downloads and set-ups you allowed.

Why: to pick models that fit your computer, run them, and join your computers into a pool on the same home network. Legal basis: contract.

The desktop app also:

- **runs models locally.** Your messages pass through our server to your computer's Ollama and the answer comes back. The app does not store your messages on the computer;
- **trains models locally**, in the Training feature. The lessons are sent to your computer for the run and deleted from it when the run ends. We store only the run's settings and results, not the lessons;
- **searches folders on your computer**, if you choose folders. The app reads text files in those folders and stores pieces of them, with search numbers, in its own folder on your computer. Only the folder path and counts are sent to us. When a chat needs it, the matching passages are sent with their file paths for that reply. This search is free and stays on your computer;
- **keeps long documents on your computer.** When you attach a long document while the desktop app is online, its pieces may be stored on that computer instead of on our servers.

Those local files are not encrypted by the app. They are protected by your computer's own account security.

### 4.5 Sharing a computer

You can share one of your computers with a person you are connected to. When they chat on your computer, their messages are processed by your computer, so you should only share with people you trust. We record whom you shared with and when. If you type a name or email that has no account, [TO FILL: depends on fix L3] we do not keep what you typed.

### 4.6 Searching your FilesystemOne files

If you turn on file search and choose FilesystemOne folders, we create a read-only link to those folders in your FilesystemOne account. We store its key encrypted. Then we read the files and store their text in pieces with search numbers. Each chat reply may include passages that match your question. Turning file search off deletes the link and every stored piece. Legal basis: contract, at your request.

### 4.7 Keys you give us

If you connect your own key for an AI service (Anthropic, OpenAI, Google, Mistral, DeepSeek, xAI, Moonshot, OpenRouter, Groq, Cerebras), a tool server, or a Hugging Face read key, we store it **encrypted** (AES-256-GCM). We use it only to make the requests you ask for. You can remove it at any time.

### 4.8 Training Lab, Arena and saved prompts

We store what you create in these features:

- **Training Lab**: the book you upload (its text, up to 400,000 characters), the lessons written from it, and exam results;
- **Arena**: projects, plans, the conversation with the master model, runs and their results;
- **saved prompts, skills, personal models, preferences and guides.**

These are kept until you delete them.

### 4.9 Payments and credit

Some features cost credit: Cloud models, rented computers, server-side indexing, and picture and 3D jobs on our servers. You buy credit through **Stripe**.

- We send Stripe your email address and your account id. Stripe collects your card details directly. They never reach our servers.
- We keep a record of every change to your credit: amount, date, what it was for, and Stripe's payment reference. These records cannot be changed. We keep them for [TO FILL: e.g. 6 years after the end of the tax year], because tax and accounting law requires it. Legal basis: legal obligation and contract.

> [TO FILL: depends on fix M1] Today a charge for a picture or 3D job stores the first 60 characters of your description in this permanent record. Remove it before publishing.

### 4.10 Rented computers

If you rent a graphics card, we start a machine with a cloud provider. The machine runs your chats, the models you chose and the files those chats make, until the rental ends. When it ends, the machine is deleted. We keep a record of the rental (card, price, times, cost) for [TO FILL].

### 4.11 Emails

We send account emails: welcome, email confirmation, password reset, password changed and new-device alerts. These are needed for your account and we do not send marketing. [TO FILL: if you add newsletters, ask for consent first.] If you write to us through the contact form, we keep your name, email, phone (if given) and message to answer you, for [TO FILL].

### 4.12 Server records (logs)

Our servers record each request: the time, the address requested, the result, how long it took, your IP address, your browser's user agent and your account id. We use these records to find faults and stop abuse. We delete them after **30 days**. Legal basis: legitimate interest in running a secure, working service.

> [TO FILL: depends on fix H1] Today these records also keep the request and reply bodies, up to 16 KB each, and that includes chat messages. Admins can read them. This sentence is only true once request and reply bodies are no longer stored, or are limited to errors with personal fields removed. Until then the policy must say that the content of requests, including messages, is kept for 30 days.

### 4.13 In your browser

See the [Cookie notice](cookie-notice.md). In short: sign-in cookies, and settings kept in your browser, such as theme and last-chosen computer. There are no advertising or analytics cookies.

## 5. Who receives your data

We use these companies to run Mollama. Each one gets only what its job needs. The full list, with locations, is in the [Data processing summary](data-processing-summary.md).

| Who | What they get | When |
|---|---|---|
| Render (hosting) | Everything passes through our servers there; they also run the sandboxes where programs a model writes run, with the files the program needs | Always; sandboxes only when a program runs |
| MongoDB Atlas (database) | Everything we store | Always |
| [TO FILL: Redis host] | Short-lived session data and your profile cache (up to 1 hour) | Always |
| Google (Gmail SMTP) | Your email address and the email we send you | When we email you |
| Stripe | Your email and account id, the amount | When you buy credit |
| Hyperstack (NexGen Cloud) | **The whole chat**, including attachments, for answers from Mollama's Cloud models; also hosts rented computers | Only if you use Cloud models or rent |
| RunPod | Rented computers run your chats; picture and 3D jobs get your description (up to 1,000 characters) | Only if you rent, or a job runs on our servers |
| Tavily (web search) | The search words the model chose. These come from your question, but we send no name or account details | When the model searches the web |
| Public reference sites: Wikipedia, PubMed (NCBI), ClinicalTrials.gov, openFDA, NLM's ICD-10 lookup, CMS (Medicare) | Search words only, with no name or account details | When a model looks something up |
| Web pages the model reads | A normal page request from our server | When you or the model asks to read a page |
| Hugging Face | Model names and searches. Your own Hugging Face key, when you give one, to check it and to download gated models | When you browse or train models |
| AI services you connect with your own key | The whole chat | Only for chats on those services |
| Tool servers you connect | What the model sends the tool | Only when you connect one |
| FilesystemOne (our own app) | Files you save from a chat; folders you choose for file search | When you use those features |

We do not sell or share your personal data for advertising.

We may also disclose data if the law requires it, to protect people from harm, or if the business is sold. [TO FILL: lawyer to word this clause.]

## 6. Downloads to your computer

The desktop app downloads software to your computer from its makers. Each piece is downloaded only after you allow it in Settings:

| Software | Downloaded from |
|---|---|
| Ollama | ollama.com |
| llama.cpp, uv, TripoSR | GitHub |
| PyTorch | download.pytorch.org |
| Python packages | PyPI |
| Models, including SD-Turbo, TripoSR and the search model | Hugging Face |

The app also asks GitHub whether a newer version of itself exists. Those sites see your computer's internet address, as with any download.

> [TO FILL: depends on fix L5] The code turns these downloads on by default, and Ollama is set up 4 seconds after start. Either ask first, or change this paragraph.

## 7. Where your data is processed

Our servers are in [TO FILL: Render region, e.g. Oregon USA / Frankfurt EU] and our database is in [TO FILL: Atlas region]. Some providers above are in the United States. When we move personal data out of the UK or EU, we rely on [TO FILL: the EU–US Data Privacy Framework where the provider is certified, the UK Extension, or the Standard Contractual Clauses / UK International Data Transfer Addendum].

## 8. How long we keep it

| Data | How long |
|---|---|
| Account | Until you delete it. [TO FILL: and whether accounts unused for N years are deleted] |
| Chats, Lab, Arena, prompts, keys | Until you delete them or your account |
| Device sign-in records | Your 20 most recent devices [TO FILL: and no longer than N days] |
| Linked computers | Until you remove them or delete your account |
| Server logs | 30 days |
| Notifications | 30 days |
| Credit records | [TO FILL: years], as accounting law requires |
| Rental records | [TO FILL] |
| Files a program made, not yet saved | 2 hours |
| Sandboxes | Deleted after 10 idle minutes, and never kept more than 2 hours |
| Password reset links | 10 minutes |
| Email confirmation links | 24 hours |
| Contact form messages | [TO FILL] |

## 9. Your rights

Depending on where you live, you can ask to:

- see the data we hold about you (access);
- get a copy in a form you can reuse (portability);
- correct it;
- delete it;
- object to or limit how we use it;
- withdraw any consent you gave.

You can do most of this yourself:

- edit your profile in Settings;
- delete chats and other items one by one;
- remove keys, computers and file search;
- [TO FILL: depends on fix H2] delete your account in Settings;
- [TO FILL: depends on fix H3] download your data in Settings.

For anything else, write to [TO FILL: privacy email]. We will answer within one month.

You can also complain to your data protection authority. In the UK that is the Information Commissioner's Office (ico.org.uk). In the EU, it is the authority in your country.

**California residents.** We do not sell or "share" personal information as the CCPA defines it. You have the right to know, delete and correct, and we will not treat you differently for using these rights.

## 10. Children

Mollama is not for children under [TO FILL: 13 / 16 / 18 — see open question Q6]. We do not knowingly collect data from them. If you think a child has an account, write to us and we will delete it.

## 11. Security

We protect your data in these ways:

- encrypted connections (HTTPS);
- password hashing;
- encryption of the keys you give us;
- sign-in cookies that page scripts cannot read;
- limits on who can see what;
- sandboxes for programs, with no network access.

No system is perfectly safe. If a breach puts you at risk, we will tell you and the authorities as the law requires.

## 12. Changes

If we change this policy in a way that matters, we will tell you in the app or by email before the change takes effect.

## 13. Contact

[TO FILL: company name, address, privacy email]

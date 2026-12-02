# cloudLearn

cloudLearn is a web-based learning management system (LMS) for students, instructors, and administrators. It brings course content and learning workflows into one application. The supplied source identifies the LMS as adapted from EduHub; this project focuses on configuring, deploying, and demonstrating it on AWS.

## Project team

| Name | Roll number |
| --- | --- |
| Nipun Mahajan | 1024160036 |
| Aryan | 1024160119 |
| Ram Varshney | 1024160048 |

## Main features

- Account registration, sign-in, and role-based access for students, instructors, and administrators
- Courses, enrollment, modules, lectures, and course announcements
- Exams, assignments, learner submissions, grading, and gradebook workflows
- Articles, deadlines, notifications, and course achievements

Some integrations in the source, such as email, browser push, recommendations, external grading, plagiarism checking, moderation, and certificates, require their own service credentials or endpoints. Their presence in the code does not mean they are enabled in every deployment.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 16, Redux 4, React Router 5, Ant Design 4 |
| Backend | Node.js 24, Express 4 |
| Database | MongoDB 7, Mongoose 5 |
| Authentication | JSON Web Tokens (JWT), bcryptjs password hashing |
| Containers | Docker, Docker Compose |
| Cloud deployment | AWS EC2, VPC networking, security groups, AWS CloudFormation |

Express serves the compiled React frontend and API from the same origin. Docker Compose runs the app and MongoDB in separate containers. MongoDB uses an internal Compose network and the `mongo-data` named volume for persistent database files.

## Repository layout

```text
Client/                 React frontend
Server/                 Express API, models, routes, middleware
deploy/aws/ec2.yaml     CloudFormation template for the EC2 deployment
deploy/aws/README.md    Detailed AWS deployment and operations guide
Dockerfile              Multi-stage frontend and API image build
compose.yaml            App and MongoDB services for local/container deployment
compose.https.yaml      Optional HTTPS reverse-proxy overlay
```

## Run locally with Docker Compose

### Prerequisites

- Docker Engine with the Docker Compose plugin
- A copy of this repository

Create a private `.env.production` file in the repository root. Use unique random values for the secrets; do not copy real credentials into this README or commit the environment file.

```dotenv
SECRET_KEY=replace-with-a-random-secret-at-least-32-characters
MONGODB_ROOT_PASSWORD=replace-with-a-unique-random-password
MONGODB_PASSWORD=replace-with-another-unique-random-password
INSTRUCTOR_SIGNUP_CODE=optional-private-instructor-invite-code
APP_ORIGIN=http://localhost:4000
```

Start the services:

```sh
docker compose --env-file .env.production up -d --build --wait
docker compose --env-file .env.production ps
```

Open [http://localhost:4000/login](http://localhost:4000/login). Check application readiness with:

```sh
curl -fsS http://127.0.0.1:4000/healthz
```

The default Compose file binds the application to `127.0.0.1:4000`, so it is available on the host but not directly exposed to the public internet. MongoDB has no host port mapping.

Stop the containers with `docker compose --env-file .env.production down`. This preserves the named MongoDB volume. **Do not add `-v` unless you intend to delete the database volume and its data.**

## Run the frontend and API separately

Use Node.js 24 and a local MongoDB service. Open two terminals in the repository root.

**Terminal 1: API**

```sh
cd Server
npm ci
```

Set these environment variables in the terminal before starting the API:

- `SECRET_KEY`: a private random signing key (at least 32 characters in production)
- `MONGODB_ATLAS_URI`: MongoDB connection URI; for local MongoDB, `mongodb://127.0.0.1:27017/cloudlearn`

Then run:

```sh
npm start
```

**Terminal 2: frontend**

```sh
cd Client
npm ci --legacy-peer-deps
npm start
```

The development frontend proxies API requests to `http://localhost:4000`. The client prints its development URL when it starts.

## AWS deployment

The AWS template provisions one Amazon Linux 2023 EC2 `t3.small` instance and related security-group resources in an existing VPC and public subnet. The app runs on EC2 with Docker Compose; MongoDB remains on the internal Docker network and stores its data in a named volume on the instance.

See the [AWS deployment guide](deploy/aws/README.md) for stack parameters, SSH/SCP transfer, environment setup, startup, HTTPS configuration, backups, and cleanup. The deployed demonstration used port 4000 over HTTP. HTTP is not encrypted, and a public IPv4 address can change when an instance is stopped or replaced. Use the HTTPS guide and a domain before treating the deployment as production-ready.

The public demo URL recorded during deployment was <http://3.104.224.154:4000/login>. The address may have changed; verify it before sharing. No demo account password, instructor invite code, private key, or server secret is included here.

## Configuration and optional integrations

Compose requires `SECRET_KEY`, `MONGODB_ROOT_PASSWORD`, and `MONGODB_PASSWORD`. `APP_ORIGIN` sets the application origin. `INSTRUCTOR_SIGNUP_CODE` controls instructor registration when configured. Optional integrations are described in [deploy/aws/README.md](deploy/aws/README.md) and in the application configuration. Keep all production values in a private environment file or a secrets manager, never in source control.

## Health check and tests

- `GET /healthz` returns status `ok` when the application can reach MongoDB.
- Server API tests are defined under `Server/test` and can be run with `npm test` from `Server`. The test workflow uses isolated MongoDB and SMTP fixtures; follow its setup notes in the test file before running it.

## License and attribution

The upstream README credits the original EduHub contributors. Retain the upstream license and attribution files distributed with the source when copying or redistributing this project. Refer to the repository's license file if present.

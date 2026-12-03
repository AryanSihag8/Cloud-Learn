# Deploy cloudLearn on AWS

cloudLearn uses one Amazon Linux 2023 EC2 instance. Express serves both the React build and the API on the same origin. MongoDB uses an authenticated account, an internal Docker network, and a persistent volume on encrypted EBS. Caddy is optional and serves HTTPS for a hostname you already control.

## Check Free Tier eligibility

In AWS Billing, verify that the account has an active Free plan, check its remaining credits, and note its expiration date. AWS lists `t3.small` as eligible for qualifying accounts. The Free plan ends after six months or when its credits are exhausted, whichever comes first. Paid-plan accounts can incur charges. The template uses one instance, one public IPv4 address, and a 20 GiB gp3 volume. Review all three in the cost estimate for your region. [AWS Free Tier FAQ](https://aws.amazon.com/free/free-tier-faqs/) · [EC2 eligibility](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [Public IPv4 pricing](https://aws.amazon.com/vpc/pricing/)

If you already use AWS CLI, this read-only command shows the account plan and credit balance. [Free Tier account plan command](https://docs.aws.amazon.com/cli/latest/reference/freetier/get-account-plan-state.html)

```sh
aws freetier get-account-plan-state --region us-east-1
```

The template uses Standard CPU credits and creates no load balancer, NAT gateway, managed database, or Elastic IP. EBS storage remains allocated when you stop EC2. A stop and start can change the instance's public IPv4 address. [EC2 burstable performance](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/burstable-performance-instances.html) · [EC2 stop and start](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/Stop_Start.html)

## Launch the instance

1. In your AWS region, identify an existing VPC and a public subnet with a route to its internet gateway. Create or select an EC2 key pair whose private key you hold.
2. In CloudFormation, create a stack using [ec2.yaml](./ec2.yaml). Choose the VPC, subnet, key pair, and your public IPv4 address followed by `/32` for SSH. Leave `EnablePublicHttps` set to `false` for the SSH-tunnel demo. Set it to `true` if you already own a DNS hostname you can point to this instance.
3. Copy `PublicIp` from the stack outputs after creation. Instance setup installs Docker and the Compose plugin. Once you connect, `sudo cloud-init status --wait` checks setup completion.
4. Upload the source archive over SSH, or clone your source repository onto the instance. If using the archive, run `tar -xzf cloudlearn-aws-source.tar.gz -C cloudlearn` after creating the `cloudlearn` directory. Keep `Dockerfile`, `compose.yaml`, `Client`, and `Server` together in that directory.

Example from a workstation with the key file and source archive in its current directory. Replace the example address with the stack output.

```sh
scp -i cloudlearn-key.pem cloudlearn-aws-source.tar.gz ec2-user@203.0.113.10:~/
ssh -i cloudlearn-key.pem ec2-user@203.0.113.10
```

## Start the app

Run these commands on the EC2 instance from your project directory. Create the environment file once. Preserve it when updating the code because MongoDB initializes its users on the first start.

```sh
umask 077
if [ ! -e .env.production ]; then
  {
    printf 'SECRET_KEY=%s\n' "$(openssl rand -hex 32)"
    printf 'INSTRUCTOR_SIGNUP_CODE=%s\n' "$(openssl rand -hex 16)"
    printf 'MONGODB_ROOT_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'MONGODB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'APP_ORIGIN=http://localhost:8080\n'
  } > .env.production
fi
sudo docker compose --env-file .env.production up -d --build --wait
sudo docker compose --env-file .env.production ps
curl -fsS http://127.0.0.1:4000/healthz
```

Student sign-up works on the site. To create an instructor, select Instructor in the registration form and enter the invite code from the private environment file. Keep that code and the database credentials on the host. Settings for optional tools and notifications are listed in the [project README](../../README.md).

### Demo over SSH

On your workstation, forward local port 8080 to the app's loopback port on EC2. Keep this terminal open while using the site.

```sh
ssh -i cloudlearn-key.pem -N -L 8080:127.0.0.1:4000 ec2-user@203.0.113.10
```

Open `http://localhost:8080`. The browser sends traffic through the encrypted SSH connection.

### Public HTTPS with a hostname

Point your hostname's DNS A record to the stack's `PublicIp`. Enable the template's public HTTPS setting. Set `CLOUDLEARN_DOMAIN` to the hostname and `APP_ORIGIN` to its full HTTPS origin in `.env.production`. Start the HTTPS overlay from the same project directory. Caddy obtains and renews the certificate when the hostname resolves to EC2 and the instance can receive traffic on ports 80 and 443. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

```sh
sudo docker compose --env-file .env.production -f compose.yaml -f compose.https.yaml up -d --build --wait
```

Verify the deployed `/healthz` over HTTPS, then test registration, sign-in, and opening a course from its direct URL. The API and MongoDB ports stay private.

## Data and shutdown

Docker keeps MongoDB data in the named `mongo-data` volume on EC2. Back it up before replacing the instance, terminating it, or deleting the stack. Deleting the stack removes the instance and its root volume. The source archive carries the application code. Export and restore MongoDB separately to move existing local accounts, courses, and attachments. [MongoDB Database Tools backup guide](https://www.mongodb.com/docs/database-tools/mongodump/)

For a temporary pause, stop the instance in EC2. For final cleanup, back up any data you need, then delete the stack and verify that its resources are gone in AWS.

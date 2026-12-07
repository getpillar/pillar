# Remote state backend for Pillar infrastructure.
# Override bucket/region/key/dynamodb_table per environment with:
#   terraform init -backend-config="bucket=..." -backend-config="key=..."
terraform {
  backend "s3" {
    bucket         = "pillar-terraform-state-prod"
    key            = "prod/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "pillar-terraform-locks"
    encrypt        = true
  }
}


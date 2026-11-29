"""Configuration for the original Center source qualification and delivery driver.
The public one-shot request validator is the admission authority."""
import subprocess
from pathlib import Path
CANDIDATE_PIN = 'b560534fc2591e241eaa9db40a7992034f59dac8'
CANDIDATE_TREE = 'a4d33dad6878d033fc990d088599ecb5e9f0566c'
def admit():
    subprocess.run(['node', str(Path(__file__).resolve().parents[1] /
                    'validate-kernel-protected-history-request.mjs')],
                   check=True, cwd=Path(__file__).resolve().parents[2])

import io
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from contextlib import redirect_stdout
from operator_io import prompt_human_decision, stream_codex_events


class OperatorIOTests(unittest.TestCase):
    def test_explicit_human_answer(self):
        with redirect_stdout(io.StringIO()):
            answer = prompt_human_decision(
                "Quanto dura autorização offline?", interactive=True,
                input_fn=lambda _prompt: "Até 24 horas, sem colaboração")
        self.assertEqual(answer, "Até 24 horas, sem colaboração")

    def test_cancel_does_not_invent_approval(self):
        with redirect_stdout(io.StringIO()):
            answer = prompt_human_decision("Autorizar offline?", interactive=True,
                                          input_fn=lambda _prompt: "cancelar")
        self.assertIsNone(answer)

    def test_non_tty_remains_unanswered(self):
        with redirect_stdout(io.StringIO()) as output:
            answer = prompt_human_decision("Autorizar offline?", interactive=False)
        self.assertIsNone(answer)
        self.assertIn("checkpoint", output.getvalue())

    def test_empty_response_does_not_approve(self):
        with redirect_stdout(io.StringIO()):
            answer = prompt_human_decision("Autorizar offline?", interactive=True,
                                          input_fn=lambda _prompt: "")
        self.assertIsNone(answer)

    def test_streams_real_child_events_without_codex_installed(self):
        code = (
            "import json,sys\n"
            "assert sys.stdin.read() == 'prompt de teste'\n"
            "print(json.dumps({'type':'thread.started','thread_id':'synthetic'}),flush=True)\n"
            "print(json.dumps({'type':'item.started','item':{'type':'command_execution',"
            "'command':'python -m unittest'}}),flush=True)\n"
            "print(json.dumps({'type':'item.completed','item':{'type':'command_execution',"
            "'exit_code':0}}),flush=True)\n"
            "print(json.dumps({'type':'turn.completed','usage':{'input_tokens':50,"
            "'output_tokens':12}}),flush=True)\n"
        )
        with TemporaryDirectory() as directory:
            stdout = io.StringIO()
            log = io.StringIO()
            with redirect_stdout(stdout):
                status = stream_codex_events(
                    [sys.executable, "-u", "-c", code], cwd=Path(directory),
                    prompt="prompt de teste", env=os.environ.copy(),
                    timeout=5, log=log, phase="implement")
            self.assertEqual(status, 0)
            self.assertIn("python -m unittest", stdout.getvalue())
            self.assertIn("etapa concluída", stdout.getvalue())
            self.assertIn('"type": "thread.started"', log.getvalue())

    def test_stream_timeout_enforced(self):
        with TemporaryDirectory() as directory:
            with redirect_stdout(io.StringIO()):
                with self.assertRaises(subprocess.TimeoutExpired):
                    stream_codex_events(
                        [sys.executable, "-c", "import time;time.sleep(10)"],
                        cwd=Path(directory), prompt="synthetic",
                        env=os.environ.copy(), timeout=1, log=io.StringIO(),
                        phase="tests")


if __name__ == "__main__":
    unittest.main()

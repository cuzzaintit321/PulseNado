#!/usr/bin/python3
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import sys

import psutil
from collector import Monitor

ROOT = Path(__file__).resolve().parent


def remote_command(host):
    if not re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]*(@[a-zA-Z0-9_][a-zA-Z0-9_.-]*)?', host):
        raise ValueError('Enter a host alias or user@hostname')
    return ['ssh', '-T', '-oBatchMode=yes', '-oStrictHostKeyChecking=yes',
            '-oConnectTimeout=6', '-oServerAliveInterval=5', '-oServerAliveCountMax=2',
            host, 'python3 -']


def end_process(pid, created, force):
    if type(pid) is not int or pid in (0, 1, os.getpid()) or pid < 0 or not created:
        raise ValueError('Protected process')
    proc = psutil.Process(pid)
    if proc.create_time() != created or proc.uids().real != os.getuid():
        raise ValueError('Process changed or belongs to another user')
    proc.kill() if force else proc.terminate()


def main():
    import gi
    gi.require_version('Gtk', '4.0')
    gi.require_version('Adw', '1')
    gi.require_version('WebKit', '6.0')
    from gi.repository import Adw, Gtk, WebKit, GLib
    app = Adw.Application(application_id='io.github.cuzzaintit321.PulseNado')
    state = {'stop': threading.Event(), 'remote': False}

    smoke = '--smoke' in sys.argv
    state['ready'] = False

    def activate(app):
        if app.get_active_window():
            app.get_active_window().present()
            return
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_DARK)
        win = Adw.ApplicationWindow(application=app, title='PulseNado')
        win.set_default_size(1070, 800)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        header = Adw.HeaderBar()
        header.set_title_widget(Gtk.Label(label='PulseNado'))
        box.append(header)
        view = WebKit.WebView(vexpand=True, hexpand=True)
        box.append(view)
        win.set_content(box)
        manager = view.get_user_content_manager()

        def deliver(token, method, data):
            if not token.is_set():
                js = method + '(' + json.dumps(data, allow_nan=False) + ')'
                view.evaluate_javascript(js, -1, None, None, None, None, None)
            return False

        def run(token, host):
            def post(method, value):
                GLib.idle_add(deliver, token, method, value)
            try:
                if host:
                    with (ROOT/'collector.py').open() as source, subprocess.Popen(
                            remote_command(host), stdin=source, stdout=subprocess.PIPE,
                            text=True) as child:
                        def watch():
                            token.wait()
                            if child.poll() is None:
                                child.terminate()
                        threading.Thread(target=watch, daemon=True).start()
                        for line in child.stdout:
                            if token.is_set():
                                return
                            post('update', json.loads(line))
                        raise RuntimeError('SSH disconnected. Check SSH keys, known hosts and remote python3-psutil.')
                monitor = Monitor()
                while not token.is_set():
                    post('update', monitor.sample())
                    token.wait(1)
            except Exception as exc:
                post('notice', str(exc))

        def message(manager, value):
            try:
                msg = json.loads(value.to_string())
                if msg['action'] == 'ready' and smoke:
                    state['ready'] = True
                    app.quit()
                elif msg['action'] == 'connect':
                    state['stop'].set()
                    token = threading.Event()
                    state.update(stop=token, remote=bool(msg['host']))
                    threading.Thread(target=run, args=(token, msg['host']), daemon=True).start()
                elif msg['action'] == 'end' and not state['remote']:
                    end_process(msg['pid'], msg['created'], msg['force'])
                    deliver(state['stop'], 'notice', 'Signal sent')
            except Exception as exc:
                deliver(state['stop'], 'notice', str(exc))

        manager.connect('script-message-received::pulse', message)
        manager.register_script_message_handler('pulse', None)
        view.connect('context-menu', lambda *_: True)
        view.load_uri((ROOT/'index.html').as_uri())
        win.connect('close-request', lambda *_: state['stop'].set())
        win.present()

    app.connect('activate', activate)
    if smoke:
        GLib.timeout_add_seconds(20, app.quit)
    rc = app.run([sys.argv[0]])
    state['stop'].set()
    if smoke and not state['ready']:
        print('No rendered sample received', file=sys.stderr)
        return 1
    return rc


if __name__ == '__main__':
    sys.exit(main())

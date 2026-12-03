# Operations and recovery

The macOS service is a per-user LaunchAgent named `net.jardenberg.beeper-mcp-relay`. It runs after login and restarts on exit. Optional app login jobs use that same prefix. The installer does not change FileVault, automatic login, system sleep or power-management settings.

Use `beeper-mcp-relay status` for a real connection check. It performs only account discovery and returns connection state, version, tool count and read-only state. It does not print account details or read conversations.

If the check fails, confirm that Beeper Desktop is running and signed in, the Desktop API is enabled, and `beeper setup --local --json` succeeds. Then check the LaunchAgent and Tailscale route. Avoid repeating a send or change until its outcome is known.

The configuration directory and its secrets are owner-only. Logs contain startup messages and runtime failures. Private message content and CLI stderr are not logged. Retained version directories and backups are under the service directory.

## Upgrade and rollback

Install the newer release package and rerun the installer when no operation is active. The new source is staged in a separate version directory. The old version remains available, and the previous configuration and launch pointer are backed up. A failed launchctl bootstrap attempts to restore the previous launch pointer.

For manual rollback, stop the current job using `launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/net.jardenberg.beeper-mcp-relay.plist`. Restore the saved configuration and `service.plist` from the selected backup, keeping owner-only permissions, then bootstrap the restored plist. Check `status` and the gateway's health response afterward. A bootstrap success is distinct from a healthy CLI connection.

Keep the cloud Worker and local agent versions in the release record. Upgrade the gateway separately through its host's deployment workflow. Reuse the same tool names and schemas unless a documented migration requires a change.

## Uninstall

`beeper-mcp-relay uninstall` removes this package's startup jobs. It retains configuration, logs and previous versions. Remove those manually when you no longer need recovery. Remove the cloud gateway and its secrets through the hosting provider, and review any Tailscale Funnel route separately. Uninstalling this package does not remove Beeper Desktop or Tailscale.

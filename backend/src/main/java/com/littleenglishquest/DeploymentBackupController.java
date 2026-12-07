package com.littleenglishquest;

import static org.springframework.http.HttpStatus.*;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(DataMaintenance.DEPLOYMENT_PATH)
final class DeploymentBackupController {
    record Release(boolean confirmedInactive) {}
    private final DeploymentBackup deployments;
    private final byte[] authorization;

    DeploymentBackupController(DeploymentBackup deployments, @Value("${QUEST_DEPLOYMENT_SECRET:}") String secret) {
        this.deployments = deployments;
        authorization = secret.length() >= 32 ? ("Bearer " + secret).getBytes(StandardCharsets.UTF_8) : null;
    }

    @PostMapping("/{target}/backup")
    ResponseEntity<DeploymentBackup.Job> prepare(@PathVariable String target,
            @RequestHeader(value = "Authorization", defaultValue = "") String header) {
        authenticate(header);
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(deployments.prepare(target));
    }

    @GetMapping("/{target}/backup")
    ResponseEntity<DeploymentBackup.Job> status(@PathVariable String target,
            @RequestHeader(value = "Authorization", defaultValue = "") String header) throws IOException {
        authenticate(header);
        return RoomController.ok(deployments.status(target));
    }

    @GetMapping("/recovery")
    ResponseEntity<DeploymentBackup.Recovery> recovery(@RequestHeader(value = "Authorization", defaultValue = "") String header) {
        authenticate(header);
        return RoomController.ok(deployments.recovery());
    }

    @PostMapping("/{target}/dispatch")
    ResponseEntity<Void> dispatch(@PathVariable String target,
            @RequestHeader(value = "Authorization", defaultValue = "") String header) throws IOException {
        authenticate(header);
        deployments.claimDispatch(target);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @PostMapping("/{target}/release")
    ResponseEntity<Void> release(@PathVariable String target, @RequestBody Release release,
            @RequestHeader(value = "Authorization", defaultValue = "") String header) throws IOException {
        authenticate(header);
        deployments.release(target, release.confirmedInactive());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private void authenticate(String header) {
        if (authorization == null) throw new RoomError(NOT_FOUND, "DEPLOYMENT_DISABLED");
        if (!MessageDigest.isEqual(authorization, header.getBytes(StandardCharsets.UTF_8)))
            throw new RoomError(FORBIDDEN, "DEPLOYMENT_FORBIDDEN");
    }
}

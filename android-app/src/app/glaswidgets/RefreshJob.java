package app.glaswidgets;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Loads and draws all widgets every 15 minutes, the least that Android allows. */
public final class RefreshJob extends JobService {
    private static final int ID = 1;

    static void schedule(Context c) {
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        if (jobs.getPendingJob(ID) != null) return;
        jobs.schedule(new JobInfo.Builder(ID, new ComponentName(c, RefreshJob.class)).setPeriodic(15 * 60_000L).setPersisted(true).build());
    }

    @Override public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            try {
                Data.refresh(getApplicationContext(), false);
                Widgets.showAll(getApplicationContext());
            } finally {
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        return false;
    }
}
